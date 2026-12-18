export const BRAND_NAME = 'LBB Jelajah Ilmu';
export const BRAND_LOGO_CID = 'lbb-jelajah-ilmu-logo';

export const CONTACT = {
  address:
    'Jl. Durinan Gg. 2, Kelurahan Bancaran, Kecamatan Bangkalan, Kabupaten Bangkalan, Jawa Timur.',
  instagramLabel: 'Instagram',
  instagramUrl: 'https://www.instagram.com/lbbjelajahilmu/',
  whatsappLabel: 'WhatsApp',
  whatsappUrl: 'https://wa.me/6285104045417',
} as const;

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
