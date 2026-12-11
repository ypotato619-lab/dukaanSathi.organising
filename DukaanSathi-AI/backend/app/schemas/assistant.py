from pydantic import BaseModel, Field


class AssistantQueryRequest(BaseModel):
    question: str = Field(min_length=2, max_length=500)


class AssistantQueryResponse(BaseModel):
    intent: str
    answer: str
    calculation: str = ""
    data_label: str = "ACTUAL DATABASE"
    is_estimate: bool = False
    supporting_records: list[dict] = []
