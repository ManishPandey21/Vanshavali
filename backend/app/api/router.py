"""Aggregates module routers under /api/v1."""

from __future__ import annotations

from fastapi import APIRouter

from app.modules.archive.router import router as archive_router
from app.modules.astrology.router import router as astrology_router
from app.modules.calendar.router import router as calendar_router
from app.modules.collections.router import router as collections_router
from app.modules.consent.attestation import router as attestation_router
from app.modules.consent.claim_invites import router as claim_invites_router
from app.modules.consent.guardian import router as guardian_router
from app.modules.consent.personal import router as personal_consent_router
from app.modules.consent.router import router as consent_router
from app.modules.documents.router import files_router as document_files_router
from app.modules.documents.router import router as documents_router
from app.modules.evidence.router import router as evidence_router
from app.modules.extraction.router import router as extraction_router
from app.modules.family.router import router as family_router
from app.modules.family_addresses.router import router as family_addresses_router
from app.modules.gedcom.router import router as gedcom_router
from app.modules.genealogy.router import router as genealogy_router
from app.modules.geo.router import router as geo_router
from app.modules.heritage.router import router as heritage_router
from app.modules.home.router import router as home_router
from app.modules.identity.router import router as auth_router
from app.modules.kinship.router import router as kinship_router
from app.modules.lifeevents.router import router as lifeevents_router
from app.modules.masterdata.router import router as masterdata_router
from app.modules.merge.router import router as merge_router
from app.modules.notifications.router import router as reminders_router
from app.modules.notifications.router import user_router as notifications_user_router
from app.modules.ownership.router import router as ownership_router
from app.modules.platform.router import router as platform_router
from app.modules.profile_details.router import router as profile_details_router
from app.modules.property.router import router as property_router
from app.modules.public.router import router as public_router
from app.modules.public.site_impact import router as site_impact_router
from app.modules.questions.router import public_router as questions_public_router
from app.modules.questions.router import router as questions_router
from app.modules.render.router import files_router as render_files_router
from app.modules.render.router import router as render_router
from app.modules.review.router import router as review_router
from app.modules.search.router import router as search_router
from app.modules.smartadd.router import router as smartadd_router
from app.modules.sysadmin.router import router as sysadmin_router
from app.modules.takedown.router import router as takedown_router
from app.modules.traditions.router import router as traditions_router
from app.modules.translit.router import router as translit_router
from app.modules.trees.router import router as trees_router
from app.modules.visualization.router import router as visualization_router

api_router = APIRouter()
api_router.include_router(auth_router)
api_router.include_router(trees_router)
api_router.include_router(ownership_router)
api_router.include_router(genealogy_router)
api_router.include_router(smartadd_router)
api_router.include_router(masterdata_router)
api_router.include_router(kinship_router)
api_router.include_router(translit_router)
api_router.include_router(geo_router)
api_router.include_router(review_router)
api_router.include_router(lifeevents_router)
api_router.include_router(reminders_router)
api_router.include_router(calendar_router)
api_router.include_router(notifications_user_router)
api_router.include_router(visualization_router)
api_router.include_router(render_router)
api_router.include_router(render_files_router)
api_router.include_router(public_router)
api_router.include_router(site_impact_router)
api_router.include_router(evidence_router)
api_router.include_router(heritage_router)
api_router.include_router(traditions_router)
api_router.include_router(collections_router)
api_router.include_router(takedown_router)
api_router.include_router(family_router)
api_router.include_router(search_router)
api_router.include_router(consent_router)
api_router.include_router(attestation_router)
api_router.include_router(claim_invites_router)
api_router.include_router(personal_consent_router)
api_router.include_router(guardian_router)
api_router.include_router(questions_router)
api_router.include_router(questions_public_router)
api_router.include_router(merge_router)
api_router.include_router(property_router)
api_router.include_router(profile_details_router)
api_router.include_router(family_addresses_router)
api_router.include_router(documents_router)
api_router.include_router(document_files_router)
api_router.include_router(extraction_router)
api_router.include_router(astrology_router)
api_router.include_router(gedcom_router)
api_router.include_router(archive_router)
api_router.include_router(home_router)
api_router.include_router(platform_router)
api_router.include_router(sysadmin_router)
