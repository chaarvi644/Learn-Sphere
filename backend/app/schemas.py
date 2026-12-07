from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

Difficulty = Literal["beginner", "intermediate", "advanced"]
ResourceType = Literal["course", "video", "tutorial", "documentation", "certification", "project", "article"]
ProgressStatus = Literal["started", "ongoing", "completed"]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- auth / users ----------
class RegisterIn(BaseModel):
    email: EmailStr
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=8, max_length=128)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(ORM):
    id: int
    email: str
    name: str
    role: str
    is_verified: bool
    is_active: bool
    goal: str
    interests: list[str]
    skills: list[str]
    created_at: datetime


class AuthOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class EmailIn(BaseModel):
    email: EmailStr


class TokenIn(BaseModel):
    token: str


class ResetIn(BaseModel):
    token: str
    password: str = Field(min_length=8, max_length=128)


class ProfileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    goal: str | None = Field(default=None, max_length=500)
    interests: list[str] | None = None
    skills: list[str] | None = None

    @field_validator("interests", "skills")
    @classmethod
    def clean(cls, v):
        if v is None:
            return v
        return [s.strip() for s in v if s.strip()][:30]


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


# ---------- resources ----------
class ResourceBase(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    description: str = ""
    url: str = Field(min_length=8, max_length=1000)
    provider: str
    resource_type: ResourceType = "course"
    difficulty: Difficulty = "beginner"
    is_free: bool = True
    duration_minutes: int | None = Field(default=None, ge=0)
    category_id: int | None = None
    tags: list[str] = []
    thumbnail: str = ""

    @field_validator("url")
    @classmethod
    def http_only(cls, v: str) -> str:
        if not v.lower().startswith(("http://", "https://")):
            raise ValueError("URL must start with http:// or https://")
        return v


class ResourceCreate(ResourceBase):
    pass


class ResourceUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    provider: str | None = None
    resource_type: ResourceType | None = None
    difficulty: Difficulty | None = None
    is_free: bool | None = None
    duration_minutes: int | None = None
    category_id: int | None = None
    tags: list[str] | None = None
    is_active: bool | None = None


class ResourceOut(ORM):
    id: int
    title: str
    description: str
    url: str
    provider: str
    resource_type: str
    difficulty: str
    is_free: bool
    duration_minutes: int | None
    category_id: int | None
    category_name: str | None = None
    tags: list[str]
    thumbnail: str
    is_active: bool = True
    relevance: float | None = None
    is_bookmarked: bool = False
    progress_status: str | None = None


class SearchOut(BaseModel):
    items: list[ResourceOut]
    total: int
    page: int
    page_size: int
    warnings: list[str] = []


class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class CategoryOut(ORM):
    id: int
    name: str
    slug: str


class ProviderOut(ORM):
    id: int
    slug: str
    name: str
    kind: str
    website: str
    enabled: bool
    notes: str
    configured: bool = True


class ProviderUpdate(BaseModel):
    enabled: bool | None = None
    notes: str | None = None


# ---------- library ----------
class BookmarkIn(BaseModel):
    resource_id: int


class CollectionIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = ""


class CollectionOut(BaseModel):
    id: int
    name: str
    description: str
    resources: list[ResourceOut]


class NoteIn(BaseModel):
    content: str = Field(max_length=10000)


class NoteOut(ORM):
    resource_id: int
    content: str
    updated_at: datetime
    resource_title: str | None = None


class ProgressIn(BaseModel):
    status: ProgressStatus
    add_minutes: int = Field(default=0, ge=0, le=1440)


class ProgressOut(BaseModel):
    resource: ResourceOut
    status: str
    minutes_spent: int
    updated_at: datetime
    completed_at: datetime | None


# ---------- AI ----------
class RoadmapIn(BaseModel):
    goal: str = Field(min_length=2, max_length=300)
    level: Difficulty = "beginner"
    hours_per_week: int = Field(default=5, ge=1, le=60)


class StageToggle(BaseModel):
    completed: bool


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)


class ChatIn(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=30)


class SkillGapIn(BaseModel):
    role: str = Field(min_length=2, max_length=100)
    skills: list[str] | None = None
