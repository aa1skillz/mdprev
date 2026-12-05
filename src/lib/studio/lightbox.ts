/**
 * Lightbox ảnh của bản xem: ảnh nào mở được. Ảnh nằm trong liên kết giữ hành vi liên kết; ảnh hỏng (`.img-broken`) và ảnh bị chặn
 * (`.md-img-blocked`) đã được thay bằng thẻ <span> nên không bao giờ là <img>; ảnh bị bộ lọc bỏ nguồn (src="#") hoặc thiếu asset thì bỏ qua; ảnh lazy chưa nạp vẫn vào danh sách (lớp phủ tự nạp ảnh).
 * Chỉ nạp cùng giao diện lười (islands/ImageLightbox.tsx); MarkdownStudio tự kiểm tra tối thiểu (img, naturalWidth, không trong <a>) trước khi nạp nó.
 */
export const lightboxable = (i: HTMLImageElement): boolean => {
  const src = i.getAttribute('src');
  return !!i.closest('.md-doc') && !i.closest('a') && !!src && src !== '#' && i.dataset['missing'] === undefined; // chưa nạp xong (ảnh lazy dưới màn hình) vẫn vào danh sách ←/→
};
