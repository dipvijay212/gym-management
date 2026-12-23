"use client";
import { CameraIcon } from "lucide-react";
import { useRef, useState } from "react";

/** Shrinks a phone photo before upload, so it is quick on mobile data. */
export async function shrinkPhoto(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#fff";
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file; // The server checks the type and explains the problem.
  }
}

export function PhotoInput({ label, onPick }: { label: string; onPick: (file: File) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-3">
      <button type="button" onClick={() => ref.current?.click()} aria-label={label}
        className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full border border-dashed border-input bg-secondary text-secondary-foreground">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview ? <img src={preview} alt="" className="size-full object-cover" /> : <CameraIcon className="size-6" />}
      </button>
      <button type="button" className="text-sm font-medium text-primary" onClick={() => ref.current?.click()}>{label}</button>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const small = await shrinkPhoto(file);
          setPreview((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(small); });
          onPick(small);
        }} />
    </div>
  );
}
