import React from "react";
import { CROP_META, FARMER_DISPLAY } from "../copy.js";
import { FARMER_PROFILES } from "../replayConfig.js";
import { useLang } from "../langContext.jsx";

// Compact farmer & crop selector without technical IDs.
export default function FarmerPicker({ value, onChange, disabled }) {
  const { lang } = useLang();
  return (
    <div className="farmer-picker" role="group" aria-label={lang === "en" ? "Choose farmer" : "किसान चुनें"}>
      {FARMER_PROFILES.map(p => {
        const info = FARMER_DISPLAY[p.farmerId];
        const crop = CROP_META[info?.crop];
        const name = lang === "en" ? info?.nameEn : info?.nameHi;
        const cropName = lang === "en" ? crop?.en : crop?.hi;
        return (
          <button
            key={p.farmerId}
            type="button"
            aria-pressed={value === p.farmerId}
            disabled={disabled}
            onClick={() => onChange(p.farmerId)}
          >
            <strong>
              <span aria-hidden="true">{crop?.icon} </span>
              <span>{name}</span>
            </strong>
            <span>{cropName}</span>
          </button>
        );
      })}
    </div>
  );
}
