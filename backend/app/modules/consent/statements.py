"""Server-owned consent and attestation wording (ADR-0011, ADR-0054).

The client shows the text returned here and posts back ``(version, language)``; the server stores the
exact text and its SHA-256. Changing any wording means bumping the version, which makes older
answers stale so users confirm the new text.

LEGAL REVIEW PENDING (open question Q13): the notice and the family statement are the owner's text of
26 December 2026; the optional permissions, the guardian's and the claimant's statements were drafted here.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from enum import StrEnum

from app.core.errors import Conflict, NotFound, Unprocessable
from app.models.enums import ConsentPurpose


class StatementKind(StrEnum):
    FAMILY_DATA = "family_data"  # the person adding relatives to a tree
    PROFILE_CLAIM = "profile_claim"  # a relative claiming their own profile through an invite
    GUARDIAN = "guardian"  # a parent or lawful guardian, for a child's details (ADR-0054 §5)


LANGUAGES = ("en", "hi")

_STATEMENTS: dict[StatementKind, tuple[str, dict[str, str]]] = {
    StatementKind.FAMILY_DATA: (
        "2026-12-v2",
        {
            "en": (
                "I confirm that, when providing information about other individuals, I have obtained their "
                "consent or have other lawful authority to provide such information. For children, the "
                "required verifiable consent of a parent or lawful guardian must be obtained."
            ),
            "hi": (
                "मैं पुष्टि करता/करती हूँ कि अन्य व्यक्तियों की जानकारी प्रदान करते समय मैंने उनकी सहमति प्राप्त की है "
                "अथवा मुझे ऐसा करने का वैधानिक अधिकार है। बच्चों की जानकारी के लिए माता-पिता या वैध अभिभावक की "
                "आवश्यक सत्यापन योग्य सहमति प्राप्त की जानी चाहिए।"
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
    StatementKind.GUARDIAN: (
        "2026-12-v1",
        {
            "en": (
                "I am this child's parent or lawful guardian, and I am 18 or older. I consent to this private "
                "family tree keeping the child's name, family relationships and the other details our family "
                "adds, shown only to the people the tree's privacy settings allow. I can withdraw this "
                "consent or ask for the child's details to be erased at any time."
            ),
            "hi": (
                "मैं इस बच्चे का/की माता-पिता या वैध अभिभावक हूँ और मेरी आयु 18 वर्ष या अधिक है। मैं सहमति देता/देती हूँ कि "
                "यह निजी वंशवृक्ष बच्चे का नाम, पारिवारिक संबंध और हमारे परिवार द्वारा जोड़ी गई अन्य जानकारी रखे, और वह केवल "
                "उन्हीं लोगों को दिखे जिन्हें वंशवृक्ष की गोपनीयता सेटिंग अनुमति देती है। यह सहमति कभी भी वापस ली जा सकती है, और "
                "बच्चे की जानकारी मिटाने का अनुरोध कभी भी किया जा सकता है।"
            ),
        },
    ),
}

# ------------------------------------------------------------ the personal-data notice (ADR-0054)
NOTICE_VERSION = "2026-12-v1"

_NOTICE: dict[str, tuple[str, tuple[str, ...], str]] = {
    "en": (
        "Consent to Personal Data Processing",
        (
            "I voluntarily consent to Vanshavali collecting, storing and processing my personal information, "
            "including my name, contact details, family relationships, photographs and other information that "
            "I choose to provide, for creating, managing and preserving my family tree and family heritage.",
            "I understand that my information may be shared with authorised family members in accordance with "
            "applicable privacy settings and access permissions.",
            "I confirm that, when providing information about other individuals, I have obtained their consent "
            "or have other lawful authority to provide such information. For children, the required verifiable "
            "consent of a parent or lawful guardian must be obtained.",
            "I understand that I may manage my privacy settings, request access, correction or deletion of my "
            "personal information, and withdraw my consent at any time, subject to applicable law.",
            "For further information, please refer to the Privacy Policy or contact grievance@vanshavali.app.",
        ),
        "I have read and understood the above consent notice and voluntarily consent to the processing of my "
        "personal data for the stated purposes.",
    ),
    "hi": (
        "व्यक्तिगत जानकारी के उपयोग हेतु सहमति",
        (
            "मैं स्वेच्छा से वंशावली को अपनी व्यक्तिगत जानकारी, जिसमें मेरा नाम, संपर्क विवरण, पारिवारिक संबंध, तस्वीरें "
            "तथा मेरे द्वारा प्रदान की गई अन्य जानकारी शामिल हैं, को एकत्रित, सुरक्षित और संसाधित करने की सहमति "
            "देता/देती हूँ, ताकि मेरे परिवार की वंशावली एवं पारिवारिक विरासत का निर्माण, प्रबंधन और संरक्षण किया जा सके।",
            "मैं समझता/समझती हूँ कि मेरी जानकारी गोपनीयता सेटिंग्स एवं निर्धारित अनुमतियों के अनुसार अधिकृत परिवार के "
            "सदस्यों के साथ साझा की जा सकती है।",
            "मैं पुष्टि करता/करती हूँ कि अन्य व्यक्तियों की जानकारी प्रदान करते समय मैंने उनकी सहमति प्राप्त की है अथवा "
            "मुझे ऐसा करने का वैधानिक अधिकार है। बच्चों की जानकारी के लिए माता-पिता या वैध अभिभावक की आवश्यक सत्यापन "
            "योग्य सहमति प्राप्त की जानी चाहिए।",
            "मैं समझता/समझती हूँ कि लागू कानून के अधीन मैं अपनी गोपनीयता सेटिंग्स बदल सकता/सकती हूँ, अपनी व्यक्तिगत "
            "जानकारी प्राप्त करने, उसमें सुधार करने या उसे हटाने का अनुरोध कर सकता/सकती हूँ तथा किसी भी समय अपनी सहमति "
            "वापस ले सकता/सकती हूँ।",
            "अधिक जानकारी के लिए गोपनीयता नीति देखें अथवा grievance@vanshavali.app पर संपर्क करें।",
        ),
        "मैंने उपरोक्त सहमति सूचना पढ़ और समझ ली है तथा निर्दिष्ट उद्देश्यों के लिए अपनी व्यक्तिगत जानकारी के उपयोग की "
        "स्वेच्छा से सहमति देता/देती हूँ।",
    ),
}

# Each optional permission says what it allows and what happens without it.
_OPTIONAL: dict[ConsentPurpose, dict[str, tuple[str, str]]] = {
    ConsentPurpose.CONTACT: {
        "en": (
            "My phone, email and address",
            "Relatives may see them, as my privacy settings allow. Without this, only I and the tree's owner can.",
        ),
        "hi": (
            "मेरा फ़ोन, ईमेल और पता",
            "मेरी गोपनीयता सेटिंग के अनुसार रिश्तेदार इन्हें देख सकते हैं। इसके बिना केवल मैं और वंशवृक्ष के स्वामी इन्हें देख सकेंगे।",
        ),
    },
    ConsentPurpose.BIRTH_DETAILS: {
        "en": (
            "My birth details",
            "My full birth date, time and place may be used for birthdays, the family calendar and Jyotish details. "
            "Without this, only I and the tree's owner see them, and relatives get no birthday reminder for me.",
        ),
        "hi": (
            "मेरे जन्म का विवरण",
            "मेरी पूरी जन्मतिथि, समय और स्थान का उपयोग जन्मदिन, पारिवारिक कैलेंडर और ज्योतिष विवरण के लिए हो सकता है। "
            "इसके बिना इन्हें केवल मैं और वंशवृक्ष के स्वामी देख सकेंगे, और रिश्तेदारों को मेरे जन्मदिन की याद नहीं दिलाई जाएगी।",
        ),
    },
    ConsentPurpose.COMMUNITY: {
        "en": (
            "My gotra, community and religion",
            "Relatives may see what is recorded about my gotra, kuldevta, community and religion. Without this, only "
            "I and the tree's owner can.",
        ),
        "hi": (
            "मेरा गोत्र, समुदाय और धर्म",
            "मेरे गोत्र, कुलदेवता, समुदाय और धर्म के बारे में जो दर्ज है, उसे रिश्तेदार देख सकते हैं। इसके बिना केवल मैं और "
            "वंशवृक्ष के स्वामी उसे देख सकेंगे।",
        ),
    },
    ConsentPurpose.PHOTO: {
        "en": (
            "My profile photo",
            "My photo may appear beside my name in the family tree. Without this, only I see it there.",
        ),
        "hi": (
            "मेरी प्रोफ़ाइल तस्वीर",
            "वंशवृक्ष में मेरे नाम के साथ मेरी तस्वीर दिख सकती है। इसके बिना वहाँ वह केवल मुझे दिखेगी।",
        ),
    },
    ConsentPurpose.MESSAGES: {
        "en": (
            "Reminders and the family letter",
            "Vanshavali may send me the reminders and the weekly family letter that I turn on, by email, SMS or "
            "WhatsApp. Without this, none are sent. Sign-in and security messages are always sent.",
        ),
        "hi": (
            "याद दिलाने वाले संदेश और पारिवारिक पत्र",
            "मेरे चालू किए गए याद दिलाने वाले संदेश और साप्ताहिक पारिवारिक पत्र वंशावली मुझे ईमेल, SMS या WhatsApp से भेज सकती "
            "है। इसके बिना ये नहीं भेजे जाएँगे। साइन इन और सुरक्षा के संदेश हमेशा भेजे जाते हैं।",
        ),
    },
}


@dataclass(frozen=True)
class Statement:
    kind: StatementKind
    version: str
    language: str
    text: str

    @property
    def sha256(self) -> str:
        return digest(self.text)


@dataclass(frozen=True)
class Notice:
    version: str
    language: str
    title: str
    paragraphs: tuple[str, ...]
    accept_label: str
    options: dict[ConsentPurpose, tuple[str, str]]

    def wording(self, purpose: ConsentPurpose) -> str:
        """The exact words a person accepts for ``purpose``, as kept in their record."""
        if purpose == ConsentPurpose.CORE:
            return "\n\n".join([self.title, *self.paragraphs, f"☐ {self.accept_label}"])
        title, text = self.options[purpose]
        return f"☐ {title}\n\n{text}"


def digest(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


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


def _check(shown: str, version: str, language: str) -> None:
    if language not in LANGUAGES:
        raise Unprocessable("Unsupported statement language", code="unsupported_language")
    if shown != version:
        raise Conflict(
            "The wording has changed. Please read the updated statement and confirm again.",
            code="statement_outdated",
            details={"current_version": version},
        )


def verify(kind: StatementKind, version: str, language: str) -> Statement:
    """The statement the client says it showed; refuses stale versions and unknown languages."""
    _check(version, current_version(kind), language)
    return current(kind, language)


def notice(language: str | None = None) -> Notice:
    lang = _language(language)
    title, paragraphs, accept = _NOTICE[lang]
    return Notice(
        version=NOTICE_VERSION,
        language=lang,
        title=title,
        paragraphs=paragraphs,
        accept_label=accept,
        options={p: texts[lang] for p, texts in _OPTIONAL.items()},
    )


def verify_notice(version: str, language: str) -> Notice:
    _check(version, NOTICE_VERSION, language)
    return notice(language)
