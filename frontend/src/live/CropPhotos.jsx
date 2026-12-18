import React, { useEffect, useRef, useState } from "react";
import { Button } from "../ui/index.jsx";
import { fitWithin, live, liveImageUrl, liveUpload, when } from "./liveApi.js";
import { Notice, useAction, useLive, useResource } from "./context.jsx";

// Re-encode in the browser: smaller uploads, and the camera's EXIF (including GPS) is not copied.
async function shrink(file) {
  if (!file.type.startsWith("image/")) throw new Error("Choose a photo.");
  let bitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error("This photo format cannot be opened here. Try a JPEG or PNG."); }
  const { width, height } = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) throw new Error("Could not prepare the photo.");
  return blob;
}

function Photo({ farmId, photo, fieldName, canDelete, onDeleted }) {
  const { say } = useLive();
  const [url, setUrl] = useState(null);
  const [error, setError] = useState(null);
  const act = useAction();
  useEffect(() => {
    let alive = true, made = null;
    liveImageUrl(`/farms/${farmId}/photos/${photo.photo_id}`)
      .then(u => { made = u; if (alive) setUrl(u); else URL.revokeObjectURL(u); }, e => alive && setError(e));
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [farmId, photo.photo_id]);
  const label = [fieldName, photo.caption].filter(Boolean).join(" · ") || say("Crop photo", "फसल की फोटो");
  return (
    <figure className="live-photo">
      {url ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={label} width={photo.width} height={photo.height} loading="lazy" /></a>
        : <div className="live-photo-wait" aria-busy={!error}>{error ? say("Could not load", "लोड नहीं हुई") : "…"}</div>}
      <figcaption>
        <strong>{label}</strong>
        <span className="small muted">{when(photo.uploaded_at)}</span>
        {canDelete && <Button busy={act.busy} onClick={() => {
          if (!window.confirm(say("Delete this photo? This cannot be undone.", "यह फोटो हटाएँ? यह वापस नहीं आएगी।"))) return;
          act.run(async () => { await live(`/farms/${farmId}/photos/${photo.photo_id}`, { method: "DELETE" }); onDeleted(); });
        }}>{say("Delete photo", "फोटो हटाएँ")}</Button>}
      </figcaption>
      <Notice error={act.error} />
    </figure>
  );
}

export default function CropPhotos({ farm, canAdd, canDelete }) {
  const { say } = useLive();
  const photos = useResource(`/farms/${farm.farm_id}/photos`);
  const [field, setField] = useState("");
  const [caption, setCaption] = useState("");
  const [preview, setPreview] = useState(null);
  const [done, setDone] = useState(false);
  const input = useRef(null);
  const act = useAction();
  useEffect(() => () => preview && URL.revokeObjectURL(preview.url), [preview]);
  const names = Object.fromEntries(farm.fields.map(f => [f.field_id, f.name]));
  const list = photos.data?.photos || [];
  const full = photos.data && list.length >= photos.data.limit;

  const choose = e => {
    const file = e.target.files?.[0];
    setDone(false); act.setError(null);
    if (!file) return setPreview(null);
    act.run(async () => { const blob = await shrink(file); setPreview({ blob, url: URL.createObjectURL(blob) }); });
  };
  const upload = e => {
    e.preventDefault();
    if (!preview) return;
    act.run(async () => {
      const q = new URLSearchParams();
      if (field) q.set("field_id", field);
      if (caption.trim()) q.set("caption", caption.trim());
      await liveUpload(`/farms/${farm.farm_id}/photos${q.toString() ? `?${q}` : ""}`, preview.blob);
      setPreview(null); setCaption(""); setDone(true);
      if (input.current) input.current.value = "";
      photos.reload();
    });
  };

  return (
    <section className="live-photos" aria-labelledby={`photos-${farm.farm_id}`}>
      <h3 id={`photos-${farm.farm_id}`}>{say("Crop photos", "फसल की फोटो")}</h3>
      {canAdd && (full ? <p className="live-warn">{say("This farm has the most photos allowed. Delete an old one to add more.",
        "इस खेत में सबसे ज़्यादा फोटो हैं। नई जोड़ने के लिए पुरानी हटाएँ।")}</p> :
        <form className="live-form" onSubmit={upload} aria-label={say("Add a crop photo", "फसल की फोटो जोड़ें")}>
          <label>{say("Photo", "फोटो")}
            <input ref={input} type="file" accept="image/*" capture="environment" onChange={choose} /></label>
          {preview && <img className="live-photo-preview" src={preview.url} alt={say("Photo to upload", "भेजने वाली फोटो")} />}
          <label>{say("Field", "खेत")}<select value={field} onChange={e => setField(e.target.value)}>
            <option value="">{say("Whole farm", "पूरा खेत")}</option>
            {farm.fields.map(f => <option key={f.field_id} value={f.field_id}>{f.name}</option>)}</select></label>
          <label>{say("Note (optional)", "टिप्पणी (वैकल्पिक)")}<input maxLength={120} value={caption}
            placeholder={say("e.g. leaves after last night", "जैसे: कल रात के बाद पत्ते")} onChange={e => setCaption(e.target.value)} /></label>
          <Button type="submit" variant="primary" busy={act.busy} disabled={!preview}>{say("Upload photo", "फोटो भेजें")}</Button>
          <p className="small muted">{say("Photos are shrunk before upload and location data is removed. Your coordinator can see them.",
            "फोटो छोटी करके भेजी जाती है और जगह की जानकारी हटा दी जाती है। आपके समन्वयक इन्हें देख सकते हैं।")}</p>
          {done && <p role="status" className="live-ok">{say("Photo added.", "फोटो जुड़ गई।")}</p>}
          <Notice error={act.error} />
        </form>)}
      <Notice error={photos.error} />
      {photos.data && (list.length === 0 ? <p className="muted">{say("No photos yet.", "अभी कोई फोटो नहीं।")}</p> :
        <div className="live-gallery">{list.map(p => <Photo key={p.photo_id} farmId={farm.farm_id} photo={p}
          fieldName={names[p.field_id]} canDelete={canDelete} onDeleted={photos.reload} />)}</div>)}
    </section>
  );
}
