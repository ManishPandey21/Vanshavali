import { useTranslation } from "react-i18next";
import { QuestionInbox } from "../../components/questions/QuestionInbox";
import { SuggestedQuestion } from "../../components/questions/SuggestedQuestion";
import { PageHeader } from "../../components/ui/feedback";

/** Questions to relatives (ADR-0044); the "your question was answered" notice opens here. */
export function QuestionsPage() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={t("askRelative.page.title")} subtitle={t("askRelative.page.subtitle")} />
      <SuggestedQuestion />
      <QuestionInbox />
    </div>
  );
}
