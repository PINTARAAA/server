import { BRAND_NAME, CONTACT } from '../../../common/brand.js';

export { BRAND_NAME, CONTACT };

export const BRAND_LOGO_CID = 'lbb-jelajah-ilmu-logo';

export function renderTextFooter(): string[] {
  return [
    BRAND_NAME,
    `Alamat: ${CONTACT.address}`,
    `${CONTACT.instagramLabel}: ${CONTACT.instagramUrl}`,
    `${CONTACT.whatsappLabel}: ${CONTACT.whatsappUrl}`,
  ];
}

export function appendTextFooter(lines: string[]): string[] {
  return [...lines, '', '---', ...renderTextFooter()];
}
