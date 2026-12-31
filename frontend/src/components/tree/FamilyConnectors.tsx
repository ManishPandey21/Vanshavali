import { useTranslation } from "react-i18next";
import { ConnectorLines, type ConnectorsProps } from "./ConnectorLines";

export { lineageDash } from "./ConnectorLines";

/** The lines of a family chart in the reader's language. The drawing itself is shared with the films. */
export function FamilyConnectors(props: ConnectorsProps) {
  const { t } = useTranslation();
  return <ConnectorLines {...props} married={(year) => t("treeView.marriedYear", { year })} />;
}
