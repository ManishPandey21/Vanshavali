"""Every fixed word in a family film, in the film's language (ADR-0051).

Names, places, titles of events and descriptions are drawn as the family recorded them; nothing is
translated or transliterated. The renderer has no words of its own for new payloads.
"""

from __future__ import annotations

from typing import Any, Literal

from app.core.dates import DateCalendar, DatePrecision, GenealogicalDate

Locale = Literal["en", "hi"]

WORDS: dict[str, dict[str, str]] = {
    "en": {
        "ancestors_of": "Ancestors of {name}",
        "descendants_of": "Descendants of {name}",
        "ancestors": "Ancestors",
        "life_of": "The life of {name}",
        "lifespans": "Lives across generations",
        "generations_one": "1 generation",
        "generations": "{n} generations",
        "lives": "{n} lives, {first} to {last}",
        "life_one": "1 life",
        "private": "Private",
        "child": "Child",
        "not_recorded": "Not recorded",
        "already_shown": "Already shown",
        "married": "m. {year}",
        "people_one": "1 person",
        "people": "{n} people",
        "in_full_picture": "{n} more people are in this picture without a closer look",
        "in_full_picture_one": "1 more person is in this picture without a closer look",
        "made_with": "Vanshavali",
        "key_marriage": "Married",
        "key_ended": "Divorced or separated",
        "key_couple": "Parents together",
        "key_birth": "Child by birth",
        "key_adopted": "Adopted",
        "key_step": "Step or foster",
        "key_other": "Other tie",
        "self": "Starting person",
        "paternal": "Father's side",
        "maternal": "Mother's side",
        "complete": "Well documented",
        "partial": "Partly documented",
        "sparse": "Research needed",
        "living": "Living",
        "deceased": "Passed away",
        "unknown": "Not recorded",
        "other": "Other",
        "role_male": "Son",
        "role_female": "Daughter",
        "role_other": "Child",
        "kin_male": "{elder} is {younger}'s {word}",
        "kin_female": "{elder} is {younger}'s {word}",
        "kin_other": "{elder} is {younger}'s {word}",
    },
    "hi": {
        "ancestors_of": "{name} के पूर्वज",
        "descendants_of": "{name} के वंशज",
        "ancestors": "पूर्वज",
        "life_of": "{name} का जीवन",
        "lifespans": "पीढ़ियों का जीवनकाल",
        "generations_one": "1 पीढ़ी",
        "generations": "{n} पीढ़ियाँ",
        "lives": "{n} जीवन, {first} से {last}",
        "life_one": "1 जीवन",
        "private": "निजी",
        "child": "बच्चा",
        "not_recorded": "दर्ज नहीं",
        "already_shown": "पहले दिखाया गया",
        "married": "विवाह {year}",
        "people_one": "1 व्यक्ति",
        "people": "{n} लोग",
        "in_full_picture": "{n} और लोग इस चित्र में हैं, पर पास से नहीं दिखाए गए",
        "in_full_picture_one": "1 और व्यक्ति इस चित्र में है, पर पास से नहीं दिखाया गया",
        "made_with": "वंशावली",
        "key_marriage": "विवाहित",
        "key_ended": "तलाक या अलगाव",
        "key_couple": "साथ में माता-पिता",
        "key_birth": "जन्म से संतान",
        "key_adopted": "गोद लिया",
        "key_step": "सौतेला या पालक",
        "key_other": "अन्य संबंध",
        "self": "मुख्य व्यक्ति",
        "paternal": "पिता का पक्ष",
        "maternal": "माता का पक्ष",
        "complete": "पूरी जानकारी",
        "partial": "आंशिक जानकारी",
        "sparse": "खोज बाकी",
        "living": "जीवित",
        "deceased": "दिवंगत",
        "unknown": "दर्ज नहीं",
        "other": "अन्य",
        "role_male": "पुत्र",
        "role_female": "पुत्री",
        "role_other": "संतान",
        # the postposition agrees with the elder person; without a recorded sex the sentence avoids it
        "kin_male": "{elder}, {younger} के {word} हैं",
        "kin_female": "{elder}, {younger} की {word} हैं",
        "kin_other": "{younger} से {elder} का रिश्ता: {word}",
    },
}

_EVENTS_HI = {
    "birth": "जन्म",
    "naming_ceremony": "नामकरण",
    "annaprashan": "अन्नप्राशन",
    "mundan": "मुंडन",
    "upanayana": "उपनयन / जनेऊ",
    "initiation": "दीक्षा",
    "education": "शिक्षा",
    "graduation": "स्नातक / उपाधि",
    "engagement": "सगाई",
    "marriage": "विवाह",
    "migration": "प्रवास / स्थानांतरण",
    "employment": "नौकरी",
    "retirement": "सेवानिवृत्ति",
    "award": "पुरस्कार / सम्मान",
    "property_acquisition": "संपत्ति ली",
    "illness": "बीमारी",
    "recovery": "स्वस्थ होना",
    "pilgrimage": "तीर्थ यात्रा",
    "death": "मृत्यु",
    "memorial": "श्राद्ध / बरसी",
    "custom": "पारिवारिक घटना",
    "adoption": "गोद लेना",
    "burial": "दफ़न",
    "cremation": "अंत्येष्टि",
    "divorce": "तलाक",
    "occupation": "व्यवसाय",
    "religious_ceremony": "धार्मिक संस्कार",
    "residence": "निवास",
    "other": "अन्य",
}
_PERIODS_HI = {
    "Company rule": "कंपनी शासन",
    "British Raj": "ब्रिटिश राज",
    "Independence and Partition": "स्वतंत्रता और विभाजन",
    "Republic of India": "भारत गणराज्य",
}
_MONTHS = {
    "en": [
        "January",
        "February",
        "March",
        "April",
        "May",
        "June",
        "July",
        "August",
        "September",
        "October",
        "November",
        "December",
    ],
    "hi": ["जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"],
}
_AROUND = {
    "en": {"circa": "c. {d}", "before": "before {d}", "after": "after {d}", "range": "between {d} and {e}"},
    "hi": {"circa": "लगभग {d}", "before": "{d} से पहले", "after": "{d} के बाद", "range": "{d} और {e} के बीच"},
}


def say(locale: str, key: str, **values: Any) -> str:
    return WORDS[locale][key].format(**values)


def count(locale: str, key: str, n: int) -> str:
    return say(locale, f"{key}_one") if n == 1 else say(locale, key, n=n)


def event_label(locale: str, label: str, kind: str | None) -> str:
    """The family's own title stays; only the app's word for the kind of event is translated."""
    if locale == "hi" and kind and label == kind.replace("_", " ").capitalize():
        return _EVENTS_HI.get(kind, label)
    return label


def period_label(locale: str, label: str) -> str:
    return _PERIODS_HI.get(label, label) if locale == "hi" else label


def around_year(locale: str, display: str | None, year: int | None) -> str | None:
    """A card shows a year with its qualifier. A range is about a year, never exactly one."""
    if year is None:
        return None
    first = (display or "").split(" ")[0]
    kind = {"c.": "circa", "between": "circa", "before": "before", "after": "after"}.get(first)
    return _AROUND[locale][kind].format(d=year) if kind else str(year)


def full_date(locale: str, raw: dict[str, Any] | None) -> str | None:
    """A date as a person would say it: "5 May 1960", "लगभग मई 1960". Other calendars and lunar
    dates keep the recorded wording."""
    if not raw:
        return None
    d = GenealogicalDate.model_validate(raw)
    if d.precision == DatePrecision.UNKNOWN or d.year is None:
        return d.lunar.label() if d.lunar else None
    if d.calendar != DateCalendar.GREGORIAN or d.lunar:
        return d.display()

    def one(year: int | None, month: int | None, day: int | None) -> str:
        words = [str(day)] if day and month else []
        if month:
            words.append(_MONTHS[locale][month - 1])
        return " ".join([*words, str(year)])

    base = one(d.year, d.month, d.day)
    kind = {
        DatePrecision.CIRCA: "circa",
        DatePrecision.BEFORE: "before",
        DatePrecision.AFTER: "after",
        DatePrecision.RANGE: "range",
    }.get(d.precision)
    if kind is None:
        return base
    return _AROUND[locale][kind].format(d=base, e=one(d.end_year, d.end_month, d.end_day))
