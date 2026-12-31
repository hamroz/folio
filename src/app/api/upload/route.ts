import { initialize, get, update } from '@/core/store';
import { importFile, saveAsset, restore } from '@/core/service';
import { checkRequest, failure } from '@/server/http';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  try {
    checkRequest(request, 260_000_000);
    initialize();
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File)) throw new Error('Choose a file.');
    if (file.size > 250_000_000) throw new Error('Files must be smaller than 250 MB.');
    const buffer = Buffer.from(await file.arrayBuffer());
    const mode = form.get('mode');
    if (mode === 'restore') return Response.json({ data: await restore(buffer) });
    if (mode === 'photo') {
      if (
        !['image/jpeg', 'image/png'].includes(file.type) ||
        !(
          buffer.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ||
          buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        )
      )
        throw new Error('Choose a PNG or JPEG photograph.');
      const asset = await saveAsset(file.name, buffer, file.type);
      const profile = get('profile', 'me');
      update('profile', 'me', { ...profile, photoAssetId: asset.id }, profile.version);
      return Response.json({ data: asset });
    }
    return Response.json({ data: await importFile(file.name, buffer) });
  } catch (error) {
    return failure(error);
  }
}
