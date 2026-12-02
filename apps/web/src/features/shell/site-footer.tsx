import { platformUrl } from '@srleagues/core';
import { t } from '../../server/messages.ts';
import { legalNoteHref } from './legal-note.tsx';

/**
 * The league's name, then terms, privacy and our small mark, on every league's pages,
 * always (U-8). Terms and Privacy carry the page they are opened from (`from`), so they
 * lead back to it; our mark leads to our front page (U-8; step 2.135). On the app's
 * made-up world on a computer (`madeUp`), one quiet line says the league is made up and
 * starts over (step 2.152); on the test copy (`testCopy`), the same place says it is a
 * test copy where everyone is made up (step 2.205). Never on a real league.
 */
export function SiteFooter({
  name,
  contact,
  from = null,
  madeUp = false,
  testCopy = false,
}: {
  readonly name?: string | undefined;
  /**
   * The league's contact link and email (step 2.285, S-283): the link once given, and the
   * email only when the owner or an admin ticked "Show our contact email on the site".
   */
  readonly contact?:
    | {
        readonly contactLink: string | null;
        readonly contactEmail: string | null;
        readonly showContactEmail: boolean;
      }
    | undefined;
  readonly from?: string | null;
  readonly madeUp?: boolean;
  readonly testCopy?: boolean;
}) {
  // The league's contact email, only when it chose to show it (S-283, fix round 1).
  const shownEmail = contact?.showContactEmail === true ? contact.contactEmail : null;
  return (
    <footer className="site-footer">
      <div className="site-column">
        {name ? (
          <p className="site-footer-name" dir="auto">
            {name}
          </p>
        ) : null}
        {shownEmail || contact?.contactLink ? (
          <p className="site-footer-contact" data-league-contact="">
            <span>{t('footer.contact')}</span>{' '}
            {shownEmail ? <a href={`mailto:${shownEmail}`}>{shownEmail}</a> : null}
            {shownEmail && contact?.contactLink ? ' · ' : null}
            {contact?.contactLink ? (
              <a href={contact.contactLink} rel="nofollow noopener ugc" dir="auto">
                {contact.contactLink}
              </a>
            ) : null}
          </p>
        ) : null}
        <nav aria-label={t('footer.label')}>
          <a href={legalNoteHref('terms', from)}>{t('footer.terms')}</a>
          <a href={legalNoteHref('privacy', from)}>{t('footer.privacy')}</a>
        </nav>
        <a className="powered-by" href={platformUrl('home')}>
          {t('site.poweredBy')}
        </a>
        {testCopy ? (
          <small className="site-footer-made-up" data-test-copy="">
            {t('footer.testCopy')}
          </small>
        ) : madeUp ? (
          <small className="site-footer-made-up" data-made-up="">
            {t('footer.madeUp')}
          </small>
        ) : null}
      </div>
    </footer>
  );
}
