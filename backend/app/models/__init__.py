"""Model registry. Import all models here so metadata is complete."""
from app.models.user import User  # noqa: F401
from app.models.company import Company  # noqa: F401
from app.models.profile import (  # noqa: F401
    CandidateProfile, Education, Certification, WorkExperience, Skill,
)
from app.models.cv import CV  # noqa: F401
from app.models.vacancy import VacancySource, Vacancy, VacancyRequirement  # noqa: F401
from app.models.match import CandidateMatch, SystemSetting  # noqa: F401
from app.models.document import CVVersion, CoverLetter  # noqa: F401
from app.models.application import (  # noqa: F401
    ApplicationSettings, Application, ApplicationAnswer, ApplicationEvent,
)
from app.models.subscription import Subscription, Payment  # noqa: F401
from app.models.donation import Donation  # noqa: F401
from app.models.report import Report  # noqa: F401
from app.models.notification import Notification, JobRun, PushToken  # noqa: F401
from app.models.interview import InterviewPrep  # noqa: F401
from app.models.job_analysis import JobAnalysis  # noqa: F401
from app.models.watch import CompanyWatch  # noqa: F401
from app.models.link_report import LinkReport  # noqa: F401
from app.models.vacancy_report import VacancyReport  # noqa: F401
from app.models.message import Message, UserBlock, MessageReport  # noqa: F401
from app.models.comment import CompanyComment, CommentFlag  # noqa: F401
from app.models.stored_file import StoredFile  # noqa: F401
from app.models.admin_ops import UserTag, AdminAuditLog  # noqa: F401
from app.models.scan_log import ScanLog  # noqa: F401
from app.models.spark import SparkOpen  # noqa: F401
from app.models.ad import AdApplication  # noqa: F401
from app.models.digest import DigestLog  # noqa: F401
from app.models.role_alert import RoleAlert  # noqa: F401
from app.models.usage_count import UsageClickDaily, UsageSearchDaily  # noqa: F401
from app.models.saved_opportunity import SavedOpportunity  # noqa: F401
from app.models.opportunity_tombstone import OpportunityTombstone  # noqa: F401
from app.models.organisation import (  # noqa: F401
    EmployerAccount, EmployerPlanConfig, EmployerOpportunity, EmployerEntitlement,
    EmployerInvoice, EmployerPaymentEvent, EmployerCorrection, EmployerAuditEvent,
)
from app.models.cv_audit import CVAudit  # noqa: F401
from app.models.game_tester import GameTesterRequest  # noqa: F401
from app.models.whatsapp_subscriber import WhatsAppSubscriber  # noqa: F401
