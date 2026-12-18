import type {
  MailTemplateName,
  MailTemplatePayloadMap,
  RenderedMail,
} from '../mail.types.js';
import { renderInvoiceIssued } from './invoice-issued.js';
import { renderLessonRequestNotification } from './lesson-request-notification.js';
import { renderPasswordReset } from './password-reset.js';
import { renderTutorOffer } from './tutor-offer.js';
import { renderSessionAttendanceVerification } from './session-attendance-verification.js';

export function renderMailTemplate<K extends MailTemplateName>(
  name: K,
  data: MailTemplatePayloadMap[K],
): RenderedMail {
  switch (name) {
    case 'password-reset':
      return renderPasswordReset(data as MailTemplatePayloadMap['password-reset']);
    case 'lesson-request-notification':
      return renderLessonRequestNotification(
        data as MailTemplatePayloadMap['lesson-request-notification'],
      );
    case 'tutor-offer':
      return renderTutorOffer(data as MailTemplatePayloadMap['tutor-offer']);
    case 'invoice-issued':
      return renderInvoiceIssued(data as MailTemplatePayloadMap['invoice-issued']);
    case 'session-attendance-verification':
      return renderSessionAttendanceVerification(
        data as MailTemplatePayloadMap['session-attendance-verification'],
      );
    default: {
      const exhaustive: never = name;
      throw new Error(`Unknown mail template: ${String(exhaustive)}`);
    }
  }
}

export { renderBaseLayout } from './base-layout.js';
export { escapeHtml } from './render.js';
