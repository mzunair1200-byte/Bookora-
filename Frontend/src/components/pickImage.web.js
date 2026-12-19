/** Ask for a picture and shrink it, so large photos stay well under the server's 2 MB limit. */
export default function pickImage() {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.onchange = async () => {
      try {
        const bitmap = await createImageBitmap(input.files[0]);
        const scale = Math.min(1, 1200 / bitmap.height);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        const g = canvas.getContext('2d');
        g.fillStyle = '#fff'; // JPEG has no transparency
        g.fillRect(0, 0, canvas.width, canvas.height);
        g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => resolve({ blob, preview: URL.createObjectURL(blob) }), 'image/jpeg', 0.88);
      } catch (e) {
        reject(new Error('That file could not be read as a picture.'));
      }
    };
    input.click();
  });
}
