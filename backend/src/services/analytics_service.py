import json
import datetime
from src.database.redis import RedisClient
from src.repositories.analytics import PlayerStatsRepository
from src.repositories.sports import PaymentRequestRepository
from src.repositories import (
    GroupRepository,
    GroupMemberRepository,
    EventRepository,
    PaymentRepository,
    MatchRepository,
    RsvpRepository,
    AttendanceRepository,
)
from src.exceptions.handlers import NotFoundError
from bson import ObjectId

class AnalyticsService:
    def __init__(self):
        self.player_stats = PlayerStatsRepository()
        self.groups = GroupRepository()
        self.members = GroupMemberRepository()
        self.events = EventRepository()
        self.rsvps = RsvpRepository()
        self.attendance = AttendanceRepository()
        self.payments = PaymentRepository()
        self.payment_requests = PaymentRequestRepository()
        self.matches = MatchRepository()

    async def _cache_get(self, key: str):
        try:
            redis = RedisClient.get_client()
            val = await redis.get(key)
            return json.loads(val) if val else None
        except Exception:
            return None

    async def _cache_set(self, key: str, val: dict, ttl: int = 300):
        try:
            redis = RedisClient.get_client()
            await redis.set(key, json.dumps(val), ex=ttl)
        except Exception:
            pass

    async def get_sports_dashboard_overview(self, user_id: str | None = None) -> dict:
        cache_key = f"analytics:sports:dashboard:overview:{user_id}" if user_id else "analytics:sports:dashboard:overview"
        cached = await self._cache_get(cache_key)
        if cached and "attendanceTrend" in cached and "paymentsDue" in cached:
            return cached

        if user_id:
            member_records = await self.members.find_many({"user_id": user_id})
            joined_group_ids = []
            for m in member_records:
                gid = m.get("group_id")
                if gid:
                    if ObjectId.is_valid(str(gid)):
                        joined_group_ids.append(ObjectId(str(gid)))
                    joined_group_ids.append(gid)

            user_groups = await self.groups.find_many({
                "$or": [
                    {"created_by": user_id},
                    {"_id": {"$in": joined_group_ids}}
                ]
            })
            groups_count = len(user_groups)
            user_group_ids = [str(g["id"]) for g in user_groups if "id" in g]
            user_group_obj_ids = [ObjectId(gid) for gid in user_group_ids if ObjectId.is_valid(gid)]
            all_match_ids = list(set(user_group_ids + user_group_obj_ids))

            members_count = await self.members.collection.count_documents({"group_id": {"$in": all_match_ids}}) if all_match_ids else 0
            events_count = await self.events.collection.count_documents({
                "$or": [
                    {"created_by": user_id},
                    {"group_id": {"$in": all_match_ids}}
                ]
            }) if all_match_ids else await self.events.collection.count_documents({"created_by": user_id})
            matches_played = await self.matches.collection.count_documents({
                "status": "COMPLETED",
                "group_id": {"$in": all_match_ids}
            }) if all_match_ids else 0
        else:
            groups_count = await self.groups.collection.count_documents({})
            members_count = await self.members.collection.count_documents({})
            events_count = await self.events.collection.count_documents({})
            matches_played = await self.matches.collection.count_documents({"status": "COMPLETED"})

        # Aggregation for total revenue from payments
        revenue_pipeline = [{"$match": {"payment_status": "COMPLETED"}}, {"$group": {"_id": None, "total": {"$sum": "$amount"}}}]
        revenue_res = await self.payments.collection.aggregate(revenue_pipeline).to_list(1)
        total_revenue = revenue_res[0]["total"] if revenue_res else 0.0

        due_query: dict = {"payment_status": {"$in": ["PENDING", "Pending"]}}
        if user_id and all_match_ids:
            due_query["group_id"] = {"$in": all_match_ids}
        due_pipeline = [{"$match": due_query}, {"$group": {"_id": None, "total": {"$sum": "$amount"}}}]
        due_res = await self.payments.collection.aggregate(due_pipeline).to_list(1)
        payments_due = due_res[0]["total"] if due_res else 0.0

        attendance_pct = await self.get_attendance_percentage()

        target_group_ids = all_match_ids if user_id else None
        attendance_trend = await self._calculate_attendance_trend(target_group_ids)
        payment_trend = await self._calculate_payment_trend(target_group_ids)

        overview = {
            "groups": groups_count,
            "members": members_count,
            "events": events_count,
            "paymentsDue": payments_due,
            "attendancePct": attendance_pct,
            "totalRevenue": total_revenue,
            "matchesPlayed": matches_played,
            "attendanceTrend": attendance_trend,
            "paymentTrend": payment_trend,
        }
        await self._cache_set(cache_key, overview, ttl=300)
        return overview


    async def get_top_players(self, limit: int = 10) -> list[dict]:
        return await self.player_stats.find_many({}, sort=[("performance_score", -1)], limit=limit)

    async def get_player_stats(self, player_id: str) -> dict:
        stats = await self.player_stats.find_one({"player_id": player_id})
        if not stats:
            # Return empty skeleton
            return {
                "player_id": player_id,
                "matches_played": 0, "wins": 0, "losses": 0,
                "attendance_rate": 0.0, "total_points": 0,
                "total_runs": 0, "total_goals": 0, "performance_score": 0.0
            }
        return stats

    # Example MongoDB Aggregation
    async def get_attendance_percentage(self) -> float:
        # Complex pipeline omitted for brevity, simple count vs rsvp
        pipeline = [
            {"$group": {"_id": None, "avg_attendance": {"$avg": "$attendance_rate"}}}
        ]
        result = await self.player_stats.collection.aggregate(pipeline).to_list(1)
        if result and result[0].get("avg_attendance"):
            return round(result[0]["avg_attendance"], 2)
        return 0.0

    @staticmethod
    def _parse_date_only(value) -> datetime.date | None:
        if value is None:
            return None
        if isinstance(value, datetime.datetime):
            return value.date()
        if isinstance(value, datetime.date):
            return value
        raw = str(value).strip()
        if not raw:
            return None
        try:
            return datetime.date.fromisoformat(raw[:10])
        except ValueError:
            return None

    async def _calculate_attendance_trend(self, group_ids: list | None = None) -> list[dict]:
        event_query: dict = {}
        if group_ids:
            str_ids = [str(gid) for gid in group_ids]
            event_query["group_id"] = {"$in": list(set(list(group_ids) + str_ids))}
        elif group_ids is not None:
            return []

        events = await self.events.find_many(event_query)
        event_by_id = {str(e["id"]): e for e in events if "id" in e}

        att_query: dict = {}
        if group_ids is not None:
            if not event_by_id:
                return []
            att_query["event_id"] = {"$in": list(event_by_id.keys())}

        records = await self.attendance.find_many(att_query)
        by_date: dict[str, dict[str, int]] = {}

        for rec in records:
            eid = str(rec.get("event_id") or "")
            event = event_by_id.get(eid)
            att_date = (
                self._parse_date_only(event.get("date") if event else None)
                or self._parse_date_only(rec.get("marked_at"))
                or self._parse_date_only(rec.get("updated_at"))
                or self._parse_date_only(rec.get("created_at"))
            )
            if att_date is None:
                continue

            date_key = att_date.isoformat()
            bucket = by_date.setdefault(date_key, {"going": 0, "maybe": 0})
            status = str(rec.get("attendance_status") or "").strip().lower()
            if status in ("present", "going"):
                bucket["going"] += 1
            elif status in ("absent", "maybe", "late", "not going"):
                bucket["maybe"] += 1

        sorted_dates = sorted(by_date.keys())[-8:]
        trend: list[dict] = []
        for date_key in sorted_dates:
            dt = datetime.date.fromisoformat(date_key)
            label = f"{dt.day} {dt.strftime('%b')}"
            counts = by_date[date_key]
            trend.append({
                "label": label,
                "date": date_key,
                "going": counts["going"],
                "maybe": counts["maybe"],
            })
        return trend

    async def _calculate_payment_trend(self, group_ids: list | None = None) -> list[dict]:
        now = datetime.datetime.now(datetime.timezone.utc)
        months: list[tuple[str, int, int]] = []
        month_totals: dict[tuple[int, int], dict[str, float]] = {}

        for i in range(5, -1, -1):
            m = now.month - i
            y = now.year
            while m <= 0:
                m += 12
                y -= 1
            month_date = datetime.date(y, m, 1)
            months.append((month_date.strftime("%b"), y, m))
            month_totals[(y, m)] = {"collected": 0.0, "pending": 0.0}

        if group_ids is not None and not group_ids:
            return [{"label": label, "collected": 0.0, "pending": 0.0} for label, _, _ in months]

        req_query: dict = {}
        if group_ids:
            str_ids = [str(gid) for gid in group_ids]
            req_query["group_id"] = {"$in": list(set(list(group_ids) + str_ids))}

        requests_list = await self.payment_requests.find_many(req_query)
        for req in requests_list:
            amount = float(req.get("amount") or 0.0)
            if amount <= 0:
                continue
            status = str(req.get("status") or "Pending").strip().lower()
            paid_ids = req.get("paid_member_ids") or []
            paid_count = max(int(req.get("paid_count") or 0), len(paid_ids))
            if status == "paid" and paid_count == 0:
                paid_count = 1
            total_members = max(int(req.get("total_members") or 1), paid_count, 1)

            collected_amt = amount * paid_count
            pending_amt = 0.0 if status == "paid" else amount * max(total_members - paid_count, 0)

            if collected_amt > 0:
                col_dt = (
                    self._parse_date_only(req.get("updated_at"))
                    or self._parse_date_only(req.get("created_at"))
                    or self._parse_date_only(req.get("due_date"))
                )
                if col_dt and (col_dt.year, col_dt.month) in month_totals:
                    month_totals[(col_dt.year, col_dt.month)]["collected"] += collected_amt

            if pending_amt > 0:
                pend_dt = (
                    self._parse_date_only(req.get("due_date"))
                    or self._parse_date_only(req.get("created_at"))
                )
                if pend_dt and (pend_dt.year, pend_dt.month) in month_totals:
                    month_totals[(pend_dt.year, pend_dt.month)]["pending"] += pending_amt

        # Also include direct sports payments in payments collection when present
        pay_query: dict = {}
        if group_ids:
            str_ids = [str(gid) for gid in group_ids]
            pay_query["group_id"] = {"$in": list(set(list(group_ids) + str_ids))}
        direct_payments = await self.payments.find_many(pay_query)
        for p in direct_payments:
            amount = float(p.get("amount") or 0.0)
            if amount <= 0:
                continue
            p_dt = self._parse_date_only(p.get("created_at"))
            if not p_dt or (p_dt.year, p_dt.month) not in month_totals:
                continue
            p_status = str(p.get("payment_status") or "").strip().upper()
            if p_status == "COMPLETED":
                month_totals[(p_dt.year, p_dt.month)]["collected"] += amount
            elif p_status == "PENDING":
                month_totals[(p_dt.year, p_dt.month)]["pending"] += amount

        return [
            {
                "label": label,
                "collected": float(month_totals[(year, month)]["collected"]),
                "pending": float(month_totals[(year, month)]["pending"]),
            }
            for label, year, month in months
        ]
