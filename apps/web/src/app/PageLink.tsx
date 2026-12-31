import { useTranslation } from "react-i18next";
import { addressOf, type Page } from "./pages/address";
import { TextLink } from "./ui/TextLink";

interface Props {
  page: Page;
  /** In a dialog, so what the person was doing there isn't lost. */
  isNewTab?: boolean;
}

/** From the game to one of our pages. */
export function PageLink({ page, isNewTab = false }: Props) {
  const { t } = useTranslation();
  return (
    <TextLink href={addressOf(page)} target={isNewTab ? "_blank" : undefined}>
      {t(`pages.${page}`)}
    </TextLink>
  );
}
