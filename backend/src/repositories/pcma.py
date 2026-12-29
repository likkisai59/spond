"""MongoDB repositories for Digital PCMA exams and disputes."""
from src.constants.collections import PCMA_DISPUTES, PCMA_EXAMS
from src.database.base_repository import BaseRepository


class PCMAExamRepository(BaseRepository):
    collection_name = PCMA_EXAMS

    async def ensure_indexes(self) -> None:
        await self.create_index([("player_id", 1), ("created_at", -1)])
        await self.create_index([("doctor_id", 1), ("status", 1)])
        await self.create_index([("certificate.certificate_number", 1)])


class PCMADisputeRepository(BaseRepository):
    collection_name = PCMA_DISPUTES

    async def ensure_indexes(self) -> None:
        await self.create_index([("exam_id", 1)])
        await self.create_index([("player_id", 1)])
        await self.create_index([("status", 1)])
