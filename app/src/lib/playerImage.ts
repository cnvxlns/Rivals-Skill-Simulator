/** 백엔드 DeckPlayerRequest.imageUrl의 상한과 같다. */
export const IMAGE_URL_MAX_LENGTH = 500;

/**
 * 선수 이미지로 쓸 수 있는 링크만 돌려준다. 아니면 null.
 *
 * https만 받는다. http는 혼합 콘텐츠로 막히고 javascript:·data:는 그릴 이유가 없다.
 * 저장할 때와 그릴 때 같은 기준을 써야 하므로 한곳에 둔다 — 가져온 파일의 값은 서버
 * 검증을 거치지 않고 편집기에 들어온다.
 */
export function validImageUrl(value: string | null | undefined): string | null {
  const text = value?.trim();
  if (!text || text.length > IMAGE_URL_MAX_LENGTH) return null;
  try {
    const url = new URL(text);
    return url.protocol === 'https:' && url.hostname ? text : null;
  } catch {
    return null;
  }
}
