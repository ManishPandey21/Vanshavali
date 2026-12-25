"""Server-owned consent and attestation wording (ADR-0011).

The client shows the text returned here and posts back ``(version, language)``; the server stores
the SHA-256 of that exact text. Changing any wording means bumping the version, which makes older
attestations stale so users confirm the new text.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from enum import StrEnum

from app.core.errors import Conflict, NotFound, Unprocessable


class StatementKind(StrEnum):
    FAMILY_DATA = "family_data"  # the person adding relatives to a tree
    PROFILE_CLAIM = "profile_claim"  # a relative claiming their own profile through an invite


LANGUAGES = ("en", "hi")

# "2026-12-v1" (UX audit items 20 and 25): the family statement speaks of living relatives only, and both
# texts are shorter and plainer. Both need legal review before a public launch (open question Q13).
_STATEMENTS: dict[StatementKind, tuple[str, dict[str, str]]] = {
    StatementKind.FAMILY_DATA: (
        "2026-12-v1",
        {
            "en": (
                "My living relatives are happy for me to add their names and family details to this "
                "private tree. If one of them asks, I will correct or remove their details."
            ),
            "hi": (
                "इस निजी वंशवृक्ष में अपने जीवित रिश्तेदारों के नाम और पारिवारिक जानकारी जोड़ने के लिए "
                "मुझे उनकी अनुमति है। उनमें से कोई कहे, तो उनकी जानकारी सुधार दी जाएगी या हटा दी जाएगी।"
            ),
        },
    ),
    StatementKind.PROFILE_CLAIM: (
        "2026-12-v1",
        {
            "en": (
                "This is me. I agree that this private family tree may keep my name and family details, "
                "shown only to the people my privacy settings allow. I can withdraw this consent or ask "
                "for my details to be erased at any time."
            ),
            "hi": (
                "यह मैं हूँ। मैं सहमत हूँ कि यह निजी वंशवृक्ष मेरा नाम और मेरी पारिवारिक जानकारी रखे, और "
                "वह केवल उन्हीं लोगों को दिखे जिन्हें मेरी गोपनीयता सेटिंग अनुमति देती है। यह सहमति कभी भी वापस ली जा सकती है, और "
                "मेरी जानकारी मिटाने का अनुरोध कभी भी किया जा सकता है।"
            ),
        },
    ),
}


@dataclass(frozen=True)
class Statement:
    kind: StatementKind
    version: str
    language: str
    text: str

    @property
    def sha256(self) -> str:
        return hashlib.sha256(self.text.encode("utf-8")).hexdigest()


def _language(language: str | None) -> str:
    lang = (language or "en").split("-")[0].lower()
    return lang if lang in LANGUAGES else "en"


def current(kind: StatementKind, language: str | None = None) -> Statement:
    if kind not in _STATEMENTS:
        raise NotFound("Statement not found")
    version, texts = _STATEMENTS[kind]
    lang = _language(language)
    return Statement(kind=kind, version=version, language=lang, text=texts[lang])


def current_version(kind: StatementKind) -> str:
    return _STATEMENTS[kind][0]


def verify(kind: StatementKind, version: str, language: str) -> Statement:
    """The statement the client says it showed; refuses stale versions and unknown languages."""
    if language not in LANGUAGES:
        raise Unprocessable("Unsupported statement language", code="unsupported_language")
    stmt = current(kind, language)
    if version != stmt.version:
        raise Conflict(
            "The wording has changed. Please read the updated statement and confirm again.",
            code="statement_outdated",
            details={"current_version": stmt.version},
        )
    return stmt
