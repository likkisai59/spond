import json
import uuid
import asyncio
import logging
from datetime import datetime, timezone, timedelta
from src.database.redis import RedisClient
from src.database.mongo import utc_now
from src.repositories.sports import (
    GroupRepository, GroupMemberRepository, EventRepository,
    RsvpRepository, AttendanceRepository,
    SportsVenueRepository, SportsSlotRepository, SportsBookingRepository,
    PaymentRequestRepository, PollRepository, PCMARecordRepository
)
from src.repositories import UserRepository
from src.exceptions.handlers import NotFoundError, AppException
from src.services.email_service import EmailService
from src.schemas.sports import (
    GroupCreateRequest, GroupUpdateRequest,
    AddMemberRequest, UpdateMemberRoleRequest,
    EventCreateRequest, EventUpdateRequest,
    RsvpRequest, MarkAttendanceRequest,
    VenueCreateRequest, VenueUpdateRequest,
    SlotCreateRequest, SlotUpdateRequest,
    BookingCreateRequest,
    PaymentRequestCreateRequest,
    PollCreateRequest, PollVoteRequest,
    PCMASettingsUpdateRequest, PCMAQuestionnaireSubmitRequest, PCMAAssessmentSubmitRequest
)
from bson import ObjectId

logger = logging.getLogger("spond.sports")

class SportsService:
    def __init__(self):
        self.users = UserRepository()
        self.groups = GroupRepository()
        self.members = GroupMemberRepository()
        self.events = EventRepository()
        self.rsvps = RsvpRepository()
        self.attendance = AttendanceRepository()
        self.venues = SportsVenueRepository()
        self.slots = SportsSlotRepository()
        self.bookings = SportsBookingRepository()
        self.payment_requests = PaymentRequestRepository()
        self.polls = PollRepository()
        self.pcma_records = PCMARecordRepository()
        self.email_service = EmailService()

    async def _invalidate_dashboard_cache(self, *user_ids: str | None) -> None:
        try:
            redis = RedisClient.get_client()
            keys = ["analytics:sports:dashboard:overview"]
            for uid in user_ids:
                if uid:
                    keys.append(f"analytics:sports:dashboard:overview:{uid}")
            await redis.delete(*keys)
        except Exception:
            pass

    async def create_group(self, user_id: str, data: GroupCreateRequest) -> dict:
        creator_user = await self.users.find_by_id(user_id)
        if creator_user and creator_user.get("role") == "player":
            raise AppException(403, "Regular group members cannot create groups")

        existing = await self.groups.find_one({"name": data.name})
        if existing:
            raise AppException(400, "Group name already exists")
        
        group_doc = data.model_dump(exclude_unset=True, by_alias=False)
        if "logo_url" in group_doc and "logo" not in group_doc:
            group_doc["logo"] = group_doc["logo_url"]
        elif "logo" in group_doc and "logo_url" not in group_doc:
            group_doc["logo_url"] = group_doc["logo"]
        if "cover_image" in group_doc and "coverImage" not in group_doc:
            group_doc["coverImage"] = group_doc["cover_image"]
        elif "coverImage" in group_doc and "cover_image" not in group_doc:
            group_doc["cover_image"] = group_doc["coverImage"]
        group_doc.update({
            "created_by": user_id,
            "created_at": utc_now(),
            "updated_at": utc_now(),
            "member_count": 1,
            "is_pcma_enabled": False,
            "assigned_doctor_email": None
        })
        created = await self.groups.insert(group_doc)
        group_id = created["id"]
        
        # Fetch user details for the owner
        creator = None
        try:
            creator = await self.users.find_by_id(user_id)
        except Exception:
            pass
            
        creator_name = creator.get("full_name", "Unknown User") if creator else "Unknown User"
        creator_email = creator.get("email", "") if creator else ""

        # Add creator as Owner
        await self.members.insert({
            "group_id": group_id,
            "user_id": user_id,
            "name": creator_name,
            "email": creator_email,
            "role": "Owner",
            "status": "Active",
            "joined_at": utc_now()
        })

        # Invalidate dashboard cache
        try:
            redis = RedisClient.get_client()
            await redis.delete(
                "analytics:sports:dashboard:overview",
                f"analytics:sports:dashboard:overview:{user_id}"
            )
        except Exception:
            pass

        return await self.get_group(group_id)

    async def list_groups(self, user_id: str = None) -> list[dict]:
        query = {}
        if user_id:
            member_records = await self.members.find_many({"user_id": user_id})
            group_ids = []
            for m in member_records:
                gid = m.get("group_id")
                if gid:
                    if ObjectId.is_valid(str(gid)):
                        group_ids.append(ObjectId(str(gid)))
                    group_ids.append(gid)
            user_doc = await self.users.find_by_id(user_id)
            user_email = (user_doc.get("email") or "").strip().lower() if user_doc else None

            or_conditions = [
                {"created_by": user_id},
                {"_id": {"$in": group_ids}}
            ]
            if user_email:
                or_conditions.append({"assigned_doctor_email": user_email})

            query = {
                "$or": or_conditions
            }
        groups = await self.groups.find_many(query)
        for group in groups:
            members = await self.members.find_many({"group_id": group["id"]})
            for m in members:
                try:
                    if "user_id" in m:
                        user = await self.users.find_by_id(m["user_id"])
                        if user:
                            m["name"] = user.get("full_name", m.get("name", "Unknown User"))
                            m["email"] = user.get("email", m.get("email", ""))
                            continue
                except Exception:
                    pass
                m.setdefault("name", "Unknown User")
                m.setdefault("email", "")
            group["members"] = members
            group["member_count"] = len(members)
        return groups

    async def get_group(self, group_id: str) -> dict:
        group = await self.groups.find_by_id(group_id)
        if not group:
            raise NotFoundError("Group not found")
        members = await self.members.find_many({"group_id": group_id})
        for m in members:
            try:
                if "user_id" in m:
                    user = await self.users.find_by_id(m["user_id"])
                    if user:
                        m["name"] = user.get("full_name", m.get("name", "Unknown User"))
                        m["email"] = user.get("email", m.get("email", ""))
                        continue
            except Exception:
                pass
            m.setdefault("name", "Unknown User")
            m.setdefault("email", "")
        group["members"] = members
        group["member_count"] = len(members)
        return group

    async def update_group(self, group_id: str, data: GroupUpdateRequest) -> dict:
        update_data = data.model_dump(exclude_unset=True)
        if "logo_url" in update_data and "logo" not in update_data:
            update_data["logo"] = update_data["logo_url"]
        elif "logo" in update_data and "logo_url" not in update_data:
            update_data["logo_url"] = update_data["logo"]
        if "cover_image" in update_data and "coverImage" not in update_data:
            update_data["coverImage"] = update_data["cover_image"]
        elif "coverImage" in update_data and "cover_image" not in update_data:
            update_data["cover_image"] = update_data["coverImage"]
        if not update_data:
            return await self.get_group(group_id)
            
        update_data["updated_at"] = utc_now()
        updated = await self.groups.update_by_id(group_id, update_data)
        if not updated:
            raise NotFoundError("Group not found")
        return await self.get_group(group_id)

    async def delete_group(self, group_id: str) -> None:
        deleted = await self.groups.delete_by_id(group_id)
        if not deleted:
            raise NotFoundError("Group not found")
        await self.members.collection.delete_many({"group_id": group_id})
        await self.events.collection.delete_many({"group_id": group_id})

    async def update_group_permissions(self, group_id: str, permissions: dict, user: dict = None) -> dict:
        group = await self.groups.find_by_id(group_id)
        if not group:
            raise NotFoundError("Group not found")

        try:
            redis = RedisClient.get_client()
            keys_to_del = ["analytics:sports:dashboard:overview"]
            if user and "id" in user:
                keys_to_del.append(f"analytics:sports:dashboard:overview:{user['id']}")
            await redis.delete(*keys_to_del)
        except Exception:
            pass

        await self.groups.update_by_id(group_id, {
            "role_permissions": permissions,
            "updated_at": utc_now()
        })
        return await self.get_group(group_id)

    async def check_is_group_admin_or_owner(self, group_id: str, user_id: str) -> bool:
        if not group_id or not user_id:
            return False
        try:
            user = await self.users.find_by_id(user_id)
            if user and user.get("role") in ["super_admin", "admin"]:
                return True
        except Exception:
            pass

        group = await self.groups.find_by_id(group_id)
        if not group:
            return False
        if str(group.get("created_by")) == str(user_id):
            return True

        from src.database.base_repository import to_object_id
        or_conds = [{"user_id": user_id}]
        try:
            or_conds.append({"_id": to_object_id(user_id)})
        except Exception:
            pass
        member = await self.members.find_one({"group_id": group_id, "$or": or_conds})
        if member and member.get("role") in ["Owner", "Admin"]:
            return True
        return False

    async def add_member(self, group_id: str, data: AddMemberRequest, current_user: dict = None) -> dict:
        actual_user_id = data.user_id
        
        if data.email:
            user = await self.users.find_one({"email": data.email})
            if user:
                actual_user_id = user["id"]
        elif actual_user_id and "@" in actual_user_id:
            user = await self.users.find_one({"email": actual_user_id})
            if user:
                actual_user_id = user["id"]
            else:
                data.email = actual_user_id
                actual_user_id = None
                
        if actual_user_id:
            existing = await self.members.find_one({"group_id": group_id, "user_id": actual_user_id})
        elif data.email:
            existing = await self.members.find_one({"group_id": group_id, "email": data.email})
        else:
            raise AppException(400, "Email or User ID is required")
            
        if existing:
            raise AppException(400, "User is already a member")

        invite_token = uuid.uuid4().hex
        expires_at = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
            
        await self.members.insert({
            "group_id": group_id,
            "user_id": actual_user_id if actual_user_id else f"guest_{data.email}",
            "name": data.name,
            "email": data.email,
            "role": data.role,
            "status": "Pending",
            "invite_token": invite_token,
            "expires_at": expires_at,
            "inviter_id": current_user.get("id") if current_user else None,
            "joined_at": utc_now()
        })

        # Invalidate dashboard cache
        try:
            redis = RedisClient.get_client()
            keys_to_del = ["analytics:sports:dashboard:overview"]
            if current_user and "id" in current_user:
                keys_to_del.append(f"analytics:sports:dashboard:overview:{current_user['id']}")
            await redis.delete(*keys_to_del)
        except Exception:
            pass

        group = await self.get_group(group_id)
        if isinstance(group, dict):
            group["latest_invite_token"] = invite_token

        admin_name = "Club Owner"
        if current_user:
            admin_name = current_user.get("full_name") or current_user.get("name") or "Club Owner"
        group_name = group.get("name", "Sports Group")

        if data.email:
            try:
                asyncio.create_task(
                    self.email_service.send_group_invite_email(
                        to_email=data.email,
                        member_name=data.name or "Member",
                        admin_name=admin_name,
                        group_name=group_name,
                        invite_token=invite_token
                    )
                )
            except Exception as e:
                logger.error(f"Failed to dispatch invitation email: {e}")

        return group

    async def respond_to_invitation(self, token: str, action: str) -> dict:
        if not token:
            raise AppException(400, "Invitation token is required")

        member = await self.members.find_one({"invite_token": token})
        if not member:
            raise NotFoundError("Invalid or expired invitation link")

        group = await self.groups.find_by_id(member["group_id"])
        group_name = group.get("name", "Sports Group") if group else "Sports Group"

        if action == "accept":
            await self.members.collection.update_one(
                {"invite_token": token},
                {"$set": {
                    "status": "Confirmed",
                    "joined_at": utc_now()
                }}
            )
            return {
                "status": "success",
                "action": "accepted",
                "group_name": group_name,
                "group_id": member["group_id"],
                "member_name": member.get("name", "Member")
            }
        elif action == "reject":
            await self.members.collection.update_one(
                {"invite_token": token},
                {"$set": {
                    "status": "Rejected"
                }}
            )
            return {
                "status": "success",
                "action": "rejected",
                "group_name": group_name,
                "group_id": member["group_id"],
                "member_name": member.get("name", "Member")
            }
        else:
            raise AppException(400, "Invalid action. Must be 'accept' or 'reject'")

    async def get_invitation_preview(self, token: str) -> dict:
        if not token:
            raise AppException(400, "Invitation token is required")

        member = await self.members.find_one({"invite_token": token})
        if not member:
            raise NotFoundError("Invalid invitation link")

        group = await self.groups.find_by_id(member["group_id"])
        if not group:
            raise NotFoundError("Group no longer exists")

        is_expired = False
        expires_at = member.get("expires_at")
        if expires_at:
            try:
                exp_dt = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
                if exp_dt < datetime.now(timezone.utc):
                    is_expired = True
            except Exception:
                pass

        inviter_name = "Club Coach"
        if member.get("inviter_id"):
            inviter = await self.users.find_by_id(member["inviter_id"])
            if inviter:
                inviter_name = inviter.get("full_name") or inviter.get("name") or "Club Coach"

        group_id_str = str(group.get("_id") or group.get("id"))
        return {
            "token": token,
            "status": member.get("status", "Pending"),
            "role": member.get("role", "Member"),
            "is_expired": is_expired,
            "invited_email": member.get("email"),
            "member_name": member.get("name"),
            "inviter_name": inviter_name,
            "group": {
                "id": group_id_str,
                "name": group.get("name", "Sports Group"),
                "logo": group.get("logo") or group.get("logoUrl") or group.get("logo_url"),
                "cover_image": group.get("coverImage") or group.get("cover_image"),
                "sport_type": group.get("sportType") or group.get("sport_type") or "Sports",
                "category": group.get("category", "General"),
                "location": group.get("location", ""),
                "description": group.get("description", ""),
                "member_count": group.get("memberCount") or group.get("member_count") or 1,
            }
        }

    async def accept_invitation(self, token: str, current_user: dict) -> dict:
        if not token:
            raise AppException(400, "Invitation token is required")

        member = await self.members.find_one({"invite_token": token})
        if not member:
            raise NotFoundError("Invalid invitation link")

        group_id = member["group_id"]
        group = await self.groups.find_by_id(group_id)
        if not group:
            raise NotFoundError("Group no longer exists")

        expires_at = member.get("expires_at")
        if expires_at:
            try:
                exp_dt = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
                if exp_dt < datetime.now(timezone.utc):
                    raise AppException(400, "This invitation link has expired")
            except AppException:
                raise
            except Exception:
                pass

        user_id = current_user["id"]

        existing = await self.members.find_one({"group_id": group_id, "user_id": user_id})
        if existing:
            return {
                "status": "success",
                "action": "already_member",
                "group_id": group_id,
                "group_name": group.get("name", "Sports Group"),
                "message": "You are already a member of this group"
            }

        await self.members.collection.update_one(
            {"invite_token": token},
            {"$set": {
                "user_id": user_id,
                "status": "Confirmed",
                "name": current_user.get("full_name") or member.get("name"),
                "joined_at": utc_now()
            }}
        )

        try:
            redis = RedisClient.get_client()
            await redis.delete("analytics:sports:dashboard:overview", f"analytics:sports:dashboard:overview:{user_id}")
        except Exception:
            pass

        return {
            "status": "success",
            "action": "accepted",
            "group_id": group_id,
            "group_name": group.get("name", "Sports Group"),
            "member_name": current_user.get("full_name") or member.get("name")
        }

    async def remove_member(self, group_id: str, member_id: str) -> None:
        from src.database.base_repository import to_object_id
        or_conditions: list[dict] = [{"user_id": member_id}]
        try:
            or_conditions.append({"_id": to_object_id(member_id)})
        except Exception:
            pass
        deleted = await self.members.collection.delete_one({"group_id": group_id, "$or": or_conditions})
        if deleted.deleted_count == 0:
            raise NotFoundError("Member not found in group")

    async def update_member_role(self, group_id: str, member_id: str, data: UpdateMemberRoleRequest) -> dict:
        from src.database.base_repository import to_object_id
        or_conditions: list[dict] = [{"user_id": member_id}]
        try:
            or_conditions.append({"_id": to_object_id(member_id)})
        except Exception:
            pass

        updated_member = await self.members.collection.find_one_and_update(
            {"group_id": group_id, "$or": or_conditions},
            {"$set": {"role": data.role, "updated_at": utc_now().isoformat()}},
            return_document=True,
        )
        if not updated_member:
            raise NotFoundError("Member not found in group")

        target_user_id = updated_member.get("user_id")
        if (not target_user_id or str(target_user_id).startswith("guest_")) and updated_member.get("email"):
            user_doc = await self.users.find_active_by_email(updated_member["email"])
            if user_doc:
                target_user_id = user_doc["id"]

        group = await self.groups.find_by_id(group_id)
        return {
            "group_id": group_id,
            "member_id": member_id,
            "user_id": str(target_user_id) if target_user_id and not str(target_user_id).startswith("guest_") else None,
            "role": data.role,
            "group_name": group.get("name", "your group") if group else "your group",
        }

    # Events
    async def create_event(self, user_id: str, data: EventCreateRequest) -> dict:
        if not await self.check_is_group_admin_or_owner(data.group_id, user_id):
            raise AppException(403, "Only club admins can create events")

        event_doc = data.model_dump(exclude_unset=True)
        name_val = data.name or data.title or "Event"
        event_doc["name"] = name_val
        event_doc["title"] = name_val

        type_val = data.type or data.event_type or "Training"
        event_doc["type"] = type_val
        event_doc["event_type"] = type_val

        event_doc.update({
            "created_by": user_id,
            "status": "Upcoming",
            "created_at": utc_now(),
            "updated_at": utc_now(),
        })
        created = await self.events.insert(event_doc)

        # Invalidate dashboard cache
        try:
            redis = RedisClient.get_client()
            await redis.delete(
                "analytics:sports:dashboard:overview",
                f"analytics:sports:dashboard:overview:{user_id}"
            )
        except Exception:
            pass

        return await self.get_event(created["id"])

    @staticmethod
    def _resolve_event_status(event: dict, recorded_attendance_count: int = 0) -> str:
        raw_status = str(event.get("status") or "Upcoming").strip()
        if raw_status in ("Cancelled", "Completed"):
            return raw_status
        if recorded_attendance_count > 0:
            return "Completed"

        date_str = str(event.get("date") or "").strip()[:10]
        if not date_str:
            return raw_status

        now = datetime.now()
        today_str = now.strftime("%Y-%m-%d")
        if date_str < today_str:
            return "Completed"
        if date_str > today_str:
            return raw_status

        now_time = now.strftime("%H:%M")
        end_time = str(event.get("end_time") or "").strip()[:5]
        start_time = str(event.get("start_time") or "").strip()[:5]
        if end_time and now_time >= end_time:
            return "Completed"
        if start_time and now_time >= start_time:
            return "Ongoing"
        return raw_status

    async def _enrich_event(self, event: dict) -> dict:
        event_id = str(event["id"])
        going = await self.attendance.collection.count_documents({
            "event_id": event_id,
            "attendance_status": {"$in": ["Going", "Present"]},
        })
        total_marked = await self.attendance.collection.count_documents({"event_id": event_id})
        maybe = await self.rsvps.collection.count_documents({"event_id": event_id, "status": "Maybe"})
        event.setdefault("name", event.get("title", "Event"))
        event.setdefault("title", event.get("name", "Event"))
        event.setdefault("type", event.get("event_type", "Training"))
        event["status"] = self._resolve_event_status(event, total_marked)
        event["attendance"] = {"going": going, "maybe": maybe, "not_responded": 0}
        return event

    async def get_event(self, event_id: str) -> dict:
        event = await self.events.find_by_id(event_id)
        if not event:
            raise NotFoundError("Event not found")
        return await self._enrich_event(event)
        
    async def list_events(self, group_id: str = None, user_id: str = None) -> list[dict]:
        query = {}
        if group_id:
            query["group_id"] = group_id
        elif user_id:
            user_groups = await self.list_groups(user_id)
            user_group_ids = [str(g["id"]) for g in user_groups if "id" in g]
            query = {
                "$or": [
                    {"created_by": user_id},
                    {"group_id": {"$in": user_group_ids}}
                ]
            }
        events = await self.events.find_many(query, sort=[("date", 1), ("created_at", -1)])
        return [await self._enrich_event(event) for event in events]

    async def update_event(self, event_id: str, data: EventUpdateRequest, user_id: str = None) -> dict:
        event = await self.events.find_by_id(event_id)
        if not event:
            raise NotFoundError("Event not found")
        if user_id and not await self.check_is_group_admin_or_owner(event.get("group_id"), user_id):
            raise AppException(403, "Only club admins can update events")

        update_data = data.model_dump(exclude_unset=True)
        if not update_data:
            return await self.get_event(event_id)
        
        update_data["updated_at"] = utc_now()
        updated = await self.events.update_by_id(event_id, update_data)
        if not updated:
            raise NotFoundError("Event not found")
        return await self.get_event(event_id)

    async def delete_event(self, event_id: str, user_id: str = None) -> None:
        event = await self.events.find_by_id(event_id)
        if not event:
            raise NotFoundError("Event not found")
        if user_id and not await self.check_is_group_admin_or_owner(event.get("group_id"), user_id):
            raise AppException(403, "Only club admins can delete events")

        deleted = await self.events.delete_by_id(event_id)
        if not deleted:
            raise NotFoundError("Event not found")

    async def rsvp_event(self, event_id: str, user_id: str, data: RsvpRequest) -> dict:
        await self.rsvps.collection.update_one(
            {"event_id": event_id, "user_id": user_id},
            {"$set": {"status": data.status, "updated_at": utc_now()}},
            upsert=True
        )
        return await self.rsvps.find_one({"event_id": event_id, "user_id": user_id})

    async def get_rsvps(self, event_id: str) -> list[dict]:
        return await self.rsvps.find_many({"event_id": event_id})

    async def mark_attendance(self, marked_by: str, data: MarkAttendanceRequest) -> dict:
        event = await self.events.find_by_id(data.event_id)
        if not event:
            raise NotFoundError("Event not found")
        is_admin = await self.check_is_group_admin_or_owner(event.get("group_id"), marked_by)
        if not is_admin:
            member = await self.members.find_one({"group_id": event.get("group_id"), "user_id": marked_by})
            if not member or member.get("role") not in ["Coach", "Owner", "Admin"]:
                raise AppException(403, "Only club admins or coaches can mark attendance")

        await self.attendance.collection.update_one(
            {"event_id": data.event_id, "user_id": data.user_id},
            {"$set": {
                "attendance_status": data.attendance_status,
                "marked_by": marked_by,
                "marked_at": utc_now()
            }},
            upsert=True
        )
        await self._invalidate_dashboard_cache(marked_by, data.user_id)
        return await self.attendance.find_one({"event_id": data.event_id, "user_id": data.user_id})

    async def get_attendance(self, event_id: str) -> list[dict]:
        return await self.attendance.find_many({"event_id": event_id})

    # Venues
    async def create_venue(self, user_id: str, data: VenueCreateRequest) -> dict:
        venue_doc = data.model_dump(exclude_unset=True)
        venue_doc.update({
            "created_by": user_id,
            "created_at": utc_now()
        })
        created = await self.venues.insert(venue_doc)
        return await self.get_venue(created["id"])

    async def get_venue(self, venue_id: str) -> dict:
        venue = await self.venues.find_by_id(venue_id)
        if not venue:
            raise NotFoundError("Venue not found")
        return venue

    async def list_venues(self, query: dict = None) -> list[dict]:
        return await self.venues.find_many(query or {})

    async def list_owner_venues(self, user_id: str) -> list[dict]:
        return await self.venues.find_many({"created_by": user_id})

    async def update_venue(self, venue_id: str, data: VenueUpdateRequest) -> dict:
        update_data = data.model_dump(exclude_unset=True)
        if update_data:
            updated = await self.venues.update_by_id(venue_id, update_data)
            if not updated:
                raise NotFoundError("Venue not found")
        return await self.get_venue(venue_id)

    async def delete_venue(self, venue_id: str) -> None:
        deleted = await self.venues.delete_by_id(venue_id)
        if not deleted:
            raise NotFoundError("Venue not found")
        await self.slots.collection.delete_many({"venue_id": venue_id})

    # Slots
    async def create_slot(self, venue_id: str, data: SlotCreateRequest, user_id: str) -> dict:
        venue = await self.get_venue(venue_id)
        if venue.get("created_by") != user_id:
            raise AppException(403, "Not authorized to create slots for this venue")
        
        slot_doc = data.model_dump(exclude_unset=True)
        slot_doc["venue_id"] = venue_id
        slot_doc.setdefault("is_available", True)
        created = await self.slots.insert(slot_doc)
        return await self.get_slot(created["id"])

    async def get_slot(self, slot_id: str) -> dict:
        slot = await self.slots.find_by_id(slot_id)
        if not slot:
            raise NotFoundError("Slot not found")
        return slot

    async def list_slots(self, venue_id: str, date: str = None) -> list[dict]:
        query = {"venue_id": venue_id}
        if date:
            query["date"] = date
        return await self.slots.find_many(query)

    async def update_slot(self, slot_id: str, data: SlotUpdateRequest) -> dict:
        update_data = data.model_dump(exclude_unset=True)
        if update_data:
            updated = await self.slots.update_by_id(slot_id, update_data)
            if not updated:
                raise NotFoundError("Slot not found")
        return await self.get_slot(slot_id)

    async def delete_slot(self, slot_id: str) -> None:
        deleted = await self.slots.delete_by_id(slot_id)
        if not deleted:
            raise NotFoundError("Slot not found")

    async def generate_slots(self, venue_id: str, data: dict, user_id: str) -> list[dict]:
        from datetime import datetime, timedelta
        
        venue = await self.get_venue(venue_id)
        if venue.get("created_by") != user_id:
            raise AppException(403, "Not authorized to create slots for this venue")

        start_date = datetime.strptime(data["start_date"], "%Y-%m-%d").date()
        end_date = datetime.strptime(data["end_date"], "%Y-%m-%d").date()
        start_time = datetime.strptime(data["start_time"], "%H:%M").time()
        end_time = datetime.strptime(data["end_time"], "%H:%M").time()
        
        duration = timedelta(minutes=data.get("slot_duration_minutes", 60))
        price = data["price"]
        
        slots_created = []
        current_date = start_date
        
        while current_date <= end_date:
            current_dt = datetime.combine(current_date, start_time)
            end_dt = datetime.combine(current_date, end_time)
            
            while current_dt + duration <= end_dt:
                slot_end_dt = current_dt + duration
                
                slot_doc = {
                    "venue_id": venue_id,
                    "date": current_date.strftime("%Y-%m-%d"),
                    "start_time": current_dt.strftime("%H:%M"),
                    "end_time": slot_end_dt.strftime("%H:%M"),
                    "price": price,
                    "is_available": True
                }
                
                created = await self.slots.insert(slot_doc)
                slots_created.append(await self.get_slot(created["id"]))
                
                current_dt = slot_end_dt
                
            current_date += timedelta(days=1)
            
        return slots_created

    # Bookings
    async def create_booking(self, user_id: str, data: BookingCreateRequest) -> dict:
        from src.database.mongo import mongo
        from src.database.redis import RedisClient
        import asyncio

        slot = await self.get_slot(data.slot_id)
        if not slot.get("is_available"):
            raise AppException(400, "Slot is not available")

        # Redis Lock for 5 mins
        redis_client = RedisClient.get_client()
        lock_key = f"lock:slot:{data.slot_id}"
        acquired = await redis_client.set(lock_key, user_id, nx=True, ex=300)
        if not acquired:
            raise AppException(400, "Slot is currently being booked by someone else")

        try:
            booking_doc = data.model_dump(exclude_unset=True)
            booking_doc.update({
                "booked_by": user_id,
                "booking_status": "HELD",
                "created_at": utc_now()
            })

            mongo_client = mongo.client
            
            # Since Motor doesn't support transactions on standalone easily without a replica set,
            # we will try to use transactions. If it fails, fallback to simple operations.
            booking_id = None
            try:
                async with await mongo_client.start_session() as session:
                    async with session.start_transaction():
                        booking_id = await self.bookings.insert(booking_doc, session=session)
                        await self.slots.collection.update_one(
                            {"_id": ObjectId(data.slot_id)},
                            {"$set": {"is_available": False}},
                            session=session
                        )
            except Exception as e:
                # Fallback to non-transactional if replSet is not fully ready
                booking_id = await self.bookings.insert(booking_doc)
                await self.slots.collection.update_one(
                    {"_id": ObjectId(data.slot_id)},
                    {"$set": {"is_available": False}}
                )
            
            booking_id_str = booking_id["id"] if isinstance(booking_id, dict) else str(booking_id)

            # Return the HELD booking, waiting for payment confirmation
            return await self.get_booking(booking_id_str)
        finally:
            # Release lock after we have successfully persisted to DB (or failed)
            await redis_client.delete(lock_key)

    async def confirm_booking(self, booking_id: str, status: str = "CONFIRMED") -> dict:
        booking = await self.get_booking(booking_id)
        if booking.get("booking_status") == status:
            return booking
            
        await self.bookings.update_by_id(booking_id, {"booking_status": status})
        return await self.get_booking(booking_id)

    async def update_booking_status(self, booking_id: str, status: str, owner_id: str) -> dict:
        booking = await self.get_booking(booking_id)
        venue = await self.get_venue(booking["venue_id"])
        if venue.get("created_by") != owner_id:
            raise AppException(403, "Not authorized to update this booking")
            
        await self.bookings.update_by_id(booking_id, {"booking_status": status.upper()})
        if status.upper() in ["REJECTED", "CANCELLED"]:
            await self.slots.update_by_id(booking["slot_id"], {"is_available": True})
        return await self.get_booking(booking_id)

    async def get_booking(self, booking_id: str) -> dict:
        booking = await self.bookings.find_by_id(booking_id)
        if not booking:
            raise NotFoundError("Booking not found")
        return booking

    async def list_bookings(self, query: dict = None) -> list[dict]:
        bookings = await self.bookings.find_many(query or {})
        for b in bookings:
            # Resolve venue name
            if b.get("venue_id"):
                venue = await self.venues.find_by_id(b["venue_id"])
                b["venueName"] = venue.get("name", "Unknown Venue") if venue else "Unknown Venue"
                
            # Resolve slot label (time)
            if b.get("slot_id"):
                slot = await self.slots.find_by_id(b["slot_id"])
                if slot:
                    b["slotLabel"] = f'{slot.get("start_time")} - {slot.get("end_time")}'
                else:
                    b["slotLabel"] = "Unknown Time"
        return bookings

    async def list_owner_bookings(self, user_id: str) -> list[dict]:
        # Find all venues owned by this user
        owner_venues = await self.venues.find_many({"created_by": user_id})
        venue_ids = [str(v["id"]) for v in owner_venues]
        
        if not venue_ids:
            return []
            
        # Find bookings for these venues
        bookings = await self.bookings.find_many({"venue_id": {"$in": venue_ids}})
        
        # Resolve user names
        for b in bookings:
            try:
                user = await self.users.find_by_id(b["booked_by"])
                if user:
                    b["booked_by"] = user.get("full_name", b["booked_by"])
            except Exception:
                # Keep original ID or fallback if it's an invalid ObjectId
                pass
        
        return bookings

    async def cancel_booking(self, booking_id: str) -> dict:
        booking = await self.get_booking(booking_id)
        if booking.get("booking_status") in ["CANCELLED", "COMPLETED"]:
            raise AppException(400, "Booking cannot be cancelled")

        updated = await self.bookings.update_by_id(booking_id, {"booking_status": "CANCELLED"})
        if not updated:
            raise NotFoundError("Booking not found")

        # Mark slot available again
        await self.slots.collection.update_one(
            {"_id": ObjectId(booking["slot_id"])},
            {"$set": {"is_available": True}}
        )
        return await self.get_booking(booking_id)

    async def create_payment_request(self, user_id: str, data: PaymentRequestCreateRequest) -> dict:
        if not await self.check_is_group_admin_or_owner(data.group_id, user_id):
            raise AppException(403, "Only club admins can request payments")

        group = await self.get_group(data.group_id)
        doc = data.model_dump(exclude_unset=True)
        doc.update({
            "created_by": user_id,
            "status": "Pending",
            "paid_count": 0,
            "paid_member_ids": [],
            "total_members": group.get("member_count", 1),
            "created_at": utc_now(),
            "updated_at": utc_now(),
        })
        created = await self.payment_requests.insert(doc)
        await self._invalidate_dashboard_cache(user_id)
        return await self.get_payment_request(created["id"])

    async def list_payment_requests(self, group_id: str = None, user_id: str = None) -> list[dict]:
        query = {}
        if group_id:
            query["group_id"] = group_id
        elif user_id:
            user_groups = await self.list_groups(user_id)
            user_group_ids = [str(g["id"]) for g in user_groups if "id" in g]
            query = {
                "$or": [
                    {"created_by": user_id},
                    {"group_id": {"$in": user_group_ids}}
                ]
            }
        items = await self.payment_requests.find_many(query, sort=[("created_at", -1)])
        if user_id:
            for item in items:
                paid_ids = item.get("paid_member_ids") or []
                item["has_paid"] = user_id in paid_ids or item.get("status") == "Paid"
        return items

    async def get_payment_request(self, request_id: str) -> dict:
        req = await self.payment_requests.find_by_id(request_id)
        if not req:
            raise NotFoundError("Payment request not found")
        return req

    async def record_member_payment(self, request_id: str, user_id: str) -> dict:
        req = await self.get_payment_request(request_id)
        paid_ids = list(set((req.get("paid_member_ids") or []) + [user_id]))
        total = req.get("total_members", 1)
        new_status = "Paid" if len(paid_ids) >= total else req.get("status", "Pending")
        updated = await self.payment_requests.update_by_id(request_id, {
            "paid_member_ids": paid_ids,
            "paid_count": len(paid_ids),
            "status": new_status,
            "updated_at": utc_now()
        })
        if not updated:
            raise NotFoundError("Payment request not found")
        updated["has_paid"] = True
        await self._invalidate_dashboard_cache(user_id, updated.get("created_by"))
        return updated

    async def update_payment_request_status(self, request_id: str, status: str = "Paid", user_id: str = None) -> dict:
        if user_id and status == "Paid":
            return await self.record_member_payment(request_id, user_id)
        updated = await self.payment_requests.update_by_id(request_id, {
            "status": status,
            "paid_count": 1 if status == "Paid" else 0,
            "updated_at": utc_now()
        })
        if not updated:
            raise NotFoundError("Payment request not found")
        await self._invalidate_dashboard_cache(user_id, updated.get("created_by"))
        return updated

    # --- Polls ---
    async def create_poll(self, user_id: str, data: PollCreateRequest) -> dict:
        if not await self.check_is_group_admin_or_owner(data.group_id, user_id):
            raise AppException(403, "Only club admins can create polls")

        labels = data.option_labels or []
        if not labels and data.options:
            labels = [opt if isinstance(opt, str) else opt.get("label", "") for opt in data.options]
        
        creator = await self.users.find_by_id(user_id)
        created_by_name = (creator.get("full_name") or creator.get("name") or "You") if creator else "You"

        poll_doc = {
            "group_id": data.group_id,
            "question": data.question,
            "multiple_choice": data.multiple_choice,
            "expires_at": data.expires_at,
            "status": "Active",
            "created_by": created_by_name,
            "user_id": user_id,
            "voted_option_ids": [],
            "user_votes": {},
            "options": [{"id": uuid.uuid4().hex[:6], "label": label, "votes": 0} for label in labels],
            "created_at": utc_now(),
            "updated_at": utc_now(),
        }
        created = await self.polls.insert(poll_doc)
        return await self._enrich_poll_for_user(created, user_id)

    async def _enrich_poll_for_user(self, poll: dict, user_id: str | None = None) -> dict:
        enriched = dict(poll)
        user_votes: dict[str, list[str]] = dict(enriched.get("user_votes") or {})
        if user_id:
            if user_votes or "user_votes" in enriched:
                enriched["voted_option_ids"] = list(user_votes.get(user_id, []))
        enriched.pop("user_votes", None)

        is_admin = bool(user_id and await self.check_is_group_admin_or_owner(enriched.get("group_id", ""), user_id))
        if not is_admin:
            return enriched

        group_id = enriched.get("group_id", "")
        group_members = await self.members.find_many({"group_id": group_id})
        member_by_uid: dict[str, dict] = {}
        for m in group_members:
            uid = str(m.get("user_id") or "")
            if uid and not uid.startswith("guest_"):
                member_by_uid[uid] = m

        user_cache: dict[str, dict] = {}
        for uid in user_votes.keys():
            if uid not in user_cache:
                u = await self.users.find_by_id(uid)
                if u:
                    user_cache[uid] = u

        options = enriched.get("options", [])
        total_votes = sum(opt.get("votes", 0) for opt in options)
        option_label_map = {opt["id"]: opt.get("label", "") for opt in options}

        voters: list[dict] = []
        voters_by_option: dict[str, list[dict]] = {opt["id"]: [] for opt in options}

        for uid, opt_ids in user_votes.items():
            if not opt_ids:
                continue
            u = user_cache.get(uid)
            m = member_by_uid.get(uid)
            voter_name = (
                (u.get("full_name") or u.get("name")) if u else None
            ) or (m.get("name") if m else None) or "Member"
            voter_email = (u.get("email") if u else None) or (m.get("email") if m else None) or ""
            voter_summary = {
                "user_id": uid,
                "name": voter_name,
                "email": voter_email,
                "option_ids": list(opt_ids),
                "option_labels": [option_label_map.get(oid, oid) for oid in opt_ids],
            }
            voters.append(voter_summary)
            for oid in opt_ids:
                if oid in voters_by_option:
                    voters_by_option[oid].append({
                        "user_id": uid,
                        "name": voter_name,
                        "email": voter_email,
                    })

        total_voters = len(voters)
        total_members = len(group_members)
        participation_percent = round((total_voters / total_members) * 100) if total_members > 0 else 0

        enriched["total_members"] = total_members
        enriched["total_voters"] = total_voters
        enriched["participation_percent"] = participation_percent
        enriched["voters"] = voters
        enriched["option_breakdown"] = [
            {
                "option_id": opt["id"],
                "label": opt.get("label", ""),
                "votes": opt.get("votes", 0),
                "percent": round((opt.get("votes", 0) / total_votes) * 100) if total_votes > 0 else 0,
                "voters": voters_by_option.get(opt["id"], []),
            }
            for opt in options
        ]
        return enriched

    async def list_polls(self, group_id: str | None = None, user_id: str | None = None) -> list[dict]:
        query = {}
        if group_id:
            query["group_id"] = group_id
            if user_id:
                user_groups = await self.list_groups(user_id)
                user_group_ids = [str(g["id"]) for g in user_groups if "id" in g]
                if group_id not in user_group_ids:
                    return []
        elif user_id:
            user_groups = await self.list_groups(user_id)
            user_group_ids = [str(g["id"]) for g in user_groups if "id" in g]
            query = {
                "$or": [
                    {"user_id": user_id},
                    {"group_id": {"$in": user_group_ids}}
                ]
            }
        else:
            return []
        polls = await self.polls.find_many(query, sort=[("created_at", -1)])
        return [await self._enrich_poll_for_user(p, user_id) for p in polls]

    async def get_poll(self, poll_id: str, user_id: str | None = None) -> dict:
        poll = await self.polls.find_by_id(poll_id)
        if not poll:
            raise NotFoundError("Poll not found")
        return await self._enrich_poll_for_user(poll, user_id)

    async def vote_poll(self, poll_id: str, user_id: str, option_id: str) -> dict:
        poll = await self.polls.find_by_id(poll_id)
        if not poll:
            raise NotFoundError("Poll not found")
        if poll.get("status") != "Active":
            raise AppException(400, "Poll is closed")

        options = poll.get("options", [])
        user_votes: dict[str, list[str]] = dict(poll.get("user_votes") or {})
        voted_ids = list(user_votes.get(user_id, []))
        is_multiple = poll.get("multiple_choice", False)

        if is_multiple:
            for opt in options:
                if opt["id"] == option_id:
                    if option_id in voted_ids:
                        opt["votes"] = max(0, opt.get("votes", 0) - 1)
                        voted_ids.remove(option_id)
                    else:
                        opt["votes"] = opt.get("votes", 0) + 1
                        voted_ids.append(option_id)
                    break
        else:
            already_voted = option_id in voted_ids
            for opt in options:
                if opt["id"] in voted_ids:
                    opt["votes"] = max(0, opt.get("votes", 0) - 1)
            voted_ids = []
            if not already_voted:
                for opt in options:
                    if opt["id"] == option_id:
                        opt["votes"] = opt.get("votes", 0) + 1
                        voted_ids.append(option_id)
                        break

        if voted_ids:
            user_votes[user_id] = voted_ids
        else:
            user_votes.pop(user_id, None)

        updated = await self.polls.update_by_id(poll_id, {
            "options": options,
            "user_votes": user_votes,
            "voted_option_ids": voted_ids,
            "updated_at": utc_now(),
        })
        return await self._enrich_poll_for_user(updated or poll, user_id)

    async def delete_poll(self, poll_id: str, user_id: str | None = None) -> None:
        poll = await self.polls.find_by_id(poll_id)
        if not poll:
            raise NotFoundError("Poll not found")
        if user_id and not await self.check_is_group_admin_or_owner(poll.get("group_id", ""), user_id):
            raise AppException(403, "Only club admins can delete polls")
        deleted = await self.polls.delete_by_id(poll_id)
        if not deleted:
            raise NotFoundError("Poll not found")

    # --- PCMA (Pre-Competition Medical Assessment) ---
    async def update_pcma_settings(self, group_id: str, data: PCMASettingsUpdateRequest, user_id: str) -> dict:
        if not await self.check_is_group_admin_or_owner(group_id, user_id):
            raise AppException(403, "Only club administrators can modify medical clearance settings")
        
        group = await self.groups.find_by_id(group_id)
        if not group:
            raise NotFoundError("Group not found")
        old_doctor = (group.get("assigned_doctor_email") or "").strip().lower()
        new_doctor = data.assigned_doctor_email.strip().lower() if data.assigned_doctor_email else None

        updated = await self.groups.update_by_id(group_id, {
            "is_pcma_enabled": data.is_pcma_enabled,
            "assigned_doctor_email": new_doctor,
            "updated_at": utc_now()
        })
        if not updated:
            raise NotFoundError("Group not found")

        # Send notification email if doctor was newly assigned or updated
        if data.is_pcma_enabled and new_doctor and new_doctor != old_doctor:
            try:
                admin_name = "Club Admin"
                if ObjectId.is_valid(str(user_id)):
                    admin_user = await self.users.find_by_id(user_id)
                    if admin_user:
                        admin_name = admin_user.get("full_name", "Club Admin")
                await self.email_service.send_doctor_assignment_email(
                    to_email=new_doctor,
                    group_name=group.get("name", "Sports Club"),
                    admin_name=admin_name
                )
            except Exception as e:
                logger.warning(f"Failed to dispatch doctor notification email: {e}")

        return updated

    async def get_medical_dashboard(self, group_id: str, user: dict) -> dict:
        group = await self.get_group(group_id)
        if not group.get("is_pcma_enabled", False):
            raise AppException(403, "Player Medical Clearance (PCMA) is not enabled for this group")

        user_id = user["id"]
        user_email = user.get("email", "").strip().lower()
        assigned_doc_email = (group.get("assigned_doctor_email") or "").strip().lower()
        is_admin_or_owner = await self.check_is_group_admin_or_owner(group_id, user_id)
        is_assigned_doctor = bool(assigned_doc_email and user_email == assigned_doc_email)

        # Ensure user has authorized access to this group
        if not is_admin_or_owner and not is_assigned_doctor:
            user_member = await self.members.find_one({"group_id": group_id, "user_id": user_id})
            if not user_member:
                raise AppException(403, "You are not authorized to access this group's medical dashboard")

        members = await self.members.find_many({"group_id": group_id})
        records = await self.pcma_records.find_many({"group_id": group_id})
        records_by_player = {str(r.get("player_id")): r for r in records}

        now = utc_now()
        roster = []
        cleared_count = 0
        pending_count = 0
        unfit_count = 0
        expired_count = 0

        for member in members:
            p_id = str(member.get("user_id") or member.get("id"))
            record = records_by_player.get(p_id, {})
            
            status = record.get("status", "Pending")
            cert = record.get("certificate") or {}
            expires_at = cert.get("expires_at")
            if expires_at and isinstance(expires_at, str):
                try:
                    expires_at = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
                except Exception:
                    pass
            if expires_at and isinstance(expires_at, datetime) and expires_at.tzinfo is None:
                expires_at = expires_at.replace(tzinfo=timezone.utc)

            if status == "Cleared" and expires_at and expires_at < now:
                status = "Expired"

            if status == "Cleared":
                cleared_count += 1
            elif status == "Unfit":
                unfit_count += 1
            elif status == "Expired":
                expired_count += 1
            else:
                status = "Pending"
                pending_count += 1

            q_data = record.get("questionnaire") or {}
            assessment_data = record.get("assessment") or {}

            roster.append({
                "player_id": p_id,
                "player_name": member.get("name") or member.get("full_name") or "Squad Member",
                "player_email": member.get("email"),
                "role": member.get("role", "Member"),
                "medical_status": status,
                "questionnaire_submitted": bool(q_data.get("submitted", False)),
                "questionnaire_submitted_at": q_data.get("submitted_at"),
                "assigned_doctor_email": assigned_doc_email or None,
                "assessed_by": assessment_data.get("doctor_name"),
                "assessed_at": assessment_data.get("assessed_at"),
                "certificate_number": cert.get("certificate_number"),
                "certificate_id": cert.get("certificate_number"),
                "expires_at": expires_at,
                "verification_url": cert.get("verification_url"),
            })

        return {
            "group_id": group_id,
            "is_pcma_enabled": True,
            "assigned_doctor_email": assigned_doc_email or None,
            "stats": {
                "total_players": len(roster),
                "cleared_count": cleared_count,
                "pending_count": pending_count,
                "unfit_count": unfit_count,
                "expired_count": expired_count,
            },
            "roster": roster
        }

    async def submit_pcma_questionnaire(self, group_id: str, player_id: str, data: PCMAQuestionnaireSubmitRequest) -> dict:
        group = await self.get_group(group_id)
        if not group.get("is_pcma_enabled", False):
            raise AppException(403, "PCMA is not enabled for this group")

        member = await self.members.find_one({"group_id": group_id, "user_id": player_id})
        if not member:
            member = await self.members.find_one({"group_id": group_id, "id": player_id})
        if not member:
            raise AppException(403, "Player is not a member of this group")

        existing = await self.pcma_records.find_one({"group_id": group_id, "player_id": player_id})
        q_payload = {
            "submitted": True,
            "submitted_at": utc_now(),
            "answers": data.model_dump(exclude_unset=True)
        }

        player_name = member.get("name") or member.get("full_name") or "Squad Member"
        if existing:
            new_status = existing.get("status", "Pending")
            if new_status == "Expired":
                new_status = "Pending"
            await self.pcma_records.update_by_id(existing["id"], {
                "player_name": player_name,
                "questionnaire": q_payload,
                "status": new_status,
                "updated_at": utc_now()
            })
            return await self.pcma_records.find_by_id(existing["id"])
        else:
            doc = {
                "group_id": group_id,
                "player_id": player_id,
                "player_name": player_name,
                "player_email": member.get("email"),
                "status": "Pending",
                "questionnaire": q_payload,
                "assessment": None,
                "certificate": None,
                "created_at": utc_now(),
                "updated_at": utc_now()
            }
            return await self.pcma_records.insert(doc)

    async def get_player_clinical_details(self, group_id: str, player_id: str, user: dict) -> dict:
        group = await self.get_group(group_id)
        if not group.get("is_pcma_enabled", False):
            raise AppException(403, "PCMA is not enabled for this group")

        user_email = user.get("email", "").strip().lower()
        assigned_doc_email = (group.get("assigned_doctor_email") or "").strip().lower()
        is_admin_or_owner = await self.check_is_group_admin_or_owner(group_id, user["id"])
        is_assigned_doc = bool(assigned_doc_email and user_email == assigned_doc_email)

        # Allow assigned doctor or owner
        if not is_assigned_doc and not is_admin_or_owner and user["id"] != player_id:
            raise AppException(403, "Only the authorized medical doctor can inspect private clinical questionnaires")

        record = await self.pcma_records.find_one({"group_id": group_id, "player_id": player_id})
        if not record:
            raise NotFoundError("No medical questionnaire found for this player")
        return record

    async def conduct_pcma_assessment(self, group_id: str, doctor_user: dict, data: PCMAAssessmentSubmitRequest) -> dict:
        group = await self.get_group(group_id)
        if not group.get("is_pcma_enabled", False):
            raise AppException(403, "PCMA is not enabled for this group")

        doc_email = doctor_user.get("email", "").strip().lower()
        assigned_doc_email = (group.get("assigned_doctor_email") or "").strip().lower()
        is_owner = await self.check_is_group_admin_or_owner(group_id, doctor_user["id"])

        if assigned_doc_email and doc_email != assigned_doc_email and not is_owner:
            raise AppException(403, "Only the assigned club medical doctor can submit clinical assessments")

        member = await self.members.find_one({"group_id": group_id, "user_id": data.player_id})
        if not member:
            member = await self.members.find_one({"group_id": group_id, "id": data.player_id})
        if not member:
            raise NotFoundError("Player not found in group")

        now = utc_now()
        doctor_name = doctor_user.get("full_name") or doctor_user.get("name") or "Dr. Medical Officer"

        assessment_payload = {
            "doctor_id": doctor_user["id"],
            "doctor_name": doctor_name,
            "doctor_email": doctor_user.get("email"),
            "assessed_at": now,
            "vitals": {
                "blood_pressure": data.blood_pressure,
                "heart_rate_bpm": data.heart_rate_bpm,
                "vision": data.vision,
                "cardiovascular": data.cardiovascular,
                "musculoskeletal": data.musculoskeletal,
            },
            "clinical_notes": data.clinical_notes,
            "outcome": data.outcome,
        }

        certificate_payload = None
        status = data.outcome  # "Fit" -> "Cleared", "Unfit" -> "Unfit"
        if data.outcome == "Fit":
            status = "Cleared"
            cert_code = uuid.uuid4().hex[:8].upper()
            cert_number = f"PCMA-{now.year}-{cert_code}"
            expires_at = now + timedelta(days=data.validity_months * 30)
            certificate_payload = {
                "certificate_number": cert_number,
                "issued_at": now,
                "expires_at": expires_at,
                "verification_url": f"/verify-certificate/{cert_number}",
                "qr_code_data": f"/verify-certificate/{cert_number}"
            }

        player_name = member.get("name") or member.get("full_name") or "Squad Member"
        existing = await self.pcma_records.find_one({"group_id": group_id, "player_id": data.player_id})
        if existing:
            await self.pcma_records.update_by_id(existing["id"], {
                "player_name": player_name,
                "assessment": assessment_payload,
                "certificate": certificate_payload,
                "status": status,
                "updated_at": now
            })
            return await self.pcma_records.find_by_id(existing["id"])
        else:
            doc = {
                "group_id": group_id,
                "player_id": data.player_id,
                "player_name": player_name,
                "player_email": member.get("email"),
                "status": status,
                "questionnaire": {"submitted": False},
                "assessment": assessment_payload,
                "certificate": certificate_payload,
                "created_at": now,
                "updated_at": now
            }
            return await self.pcma_records.insert(doc)

    async def verify_pcma_certificate(self, certificate_id: str) -> dict:
        query = {
            "$or": [
                {"certificate.certificate_number": certificate_id},
                {"certificate_number": certificate_id}
            ]
        }
        record = await self.pcma_records.find_one(query)
        if not record:
            raise NotFoundError("Medical clearance certificate not found or invalid")

        cert = record.get("certificate") or {}
        expires_at = cert.get("expires_at")
        now = utc_now()
        is_valid = True
        status = record.get("status", "Cleared")

        if expires_at and isinstance(expires_at, str):
            try:
                expires_at = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
            except Exception:
                pass
        if expires_at and isinstance(expires_at, datetime) and expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)

        if expires_at and expires_at < now:
            is_valid = False
            status = "Expired"

        return {
            "certificate_number": cert.get("certificate_number") or certificate_id,
            "player_name": record.get("player_name"),
            "status": status,
            "is_valid": is_valid,
            "issued_at": cert.get("issued_at"),
            "expires_at": expires_at,
            "doctor_name": (record.get("assessment") or {}).get("doctor_name", "Authorized Medical Officer"),
            "verification_url": cert.get("verification_url")
        }



