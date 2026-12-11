from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "DukaanSathi AI API"
    environment: str = "development"
    secret_key: str = "development-only-change-me"
    access_token_expire_minutes: int = 60
    database_url: str = "sqlite:///./dukaansathi.db"
    frontend_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    frontend_origin_regex: str = ""
    seed_demo_data: bool = True
    enable_scheduler: bool = True
    reminder_interval_minutes: int = 60
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.frontend_origins.split(",") if origin.strip()]


settings = Settings()
