import {
  detectImageMimeType,
  extensionForImageMimeType,
} from './image-upload.util.js';

describe('image upload util', () => {
  it('detects jpeg, png, and webp by magic bytes', () => {
    expect(detectImageMimeType(Buffer.from([0xff, 0xd8, 0xff, 0x00]))).toBe('image/jpeg');
    expect(
      detectImageMimeType(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
    ).toBe('image/png');
    expect(
      detectImageMimeType(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')])),
    ).toBe('image/webp');
  });

  it('rejects unknown content and maps extensions', () => {
    expect(detectImageMimeType(Buffer.from('hello'))).toBeNull();
    expect(extensionForImageMimeType('image/jpeg')).toBe('jpg');
    expect(extensionForImageMimeType('image/png')).toBe('png');
    expect(extensionForImageMimeType('image/webp')).toBe('webp');
  });
});
