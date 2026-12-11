import os

os.environ["DATABASE_URL"] = "sqlite:///./test_dukaansathi.db"
os.environ["SECRET_KEY"] = "test-secret-key-that-is-long-enough"
os.environ["SEED_DEMO_DATA"] = "false"
os.environ["ENABLE_SCHEDULER"] = "false"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.db.session import Base, engine


@pytest.fixture
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as test_client:
        yield test_client
    Base.metadata.drop_all(bind=engine)
