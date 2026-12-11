import asyncio
from contextlib import asynccontextmanager, suppress
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from app.core.config import settings
from app.db.migrate import init_and_migrate_db
from app.db.session import SessionLocal
from app import models  # noqa: F401 - registers SQLAlchemy models
from app.api.router import api_router
from app.services.seed import seed_demo_data
from app.services.scheduler import reminder_worker


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_and_migrate_db()
    if settings.seed_demo_data:
        seed_demo_data()
    worker_task = None
    if settings.enable_scheduler:
        worker_task = asyncio.create_task(reminder_worker(settings.reminder_interval_minutes))
    try:
        yield
    finally:
        if worker_task is not None:
            worker_task.cancel()
            with suppress(asyncio.CancelledError):
                await worker_task


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="DukaanSathi AI — Complete Business Management & Price Intelligence API",
    lifespan=lifespan,
)

cors_kwargs = {
    "allow_origins": settings.cors_origins,
    "allow_credentials": True,
    "allow_methods": ["*"],
    "allow_headers": ["*"],
}
if settings.frontend_origin_regex:
    cors_kwargs["allow_origin_regex"] = settings.frontend_origin_regex

app.add_middleware(CORSMiddleware, **cors_kwargs)
app.include_router(api_router)


@app.get("/health", tags=["Health"])
def health():
    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
        return {
            "status": "ok",
            "service": "dukaansathi-ai-api",
            "database": "connected",
            "environment": settings.environment,
        }
    except Exception:
        raise HTTPException(status_code=503, detail="Database connection failed")
    finally:
        db.close()
