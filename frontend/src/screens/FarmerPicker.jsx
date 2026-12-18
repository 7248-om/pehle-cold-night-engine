import React from "react";
import { FARMER_PROFILES } from "../replayConfig.js";

// Named cards instead of a dropdown: who, what crop, where.
export default function FarmerPicker({ value, onChange, disabled }) {
  return (
    <div className="farmer-picker" role="group" aria-label="Farmer">
      {FARMER_PROFILES.map(p => {
        const [name, crop, place] = p.label.split(" · ");
        return (
          <button key={p.farmerId} type="button" aria-pressed={value === p.farmerId} disabled={disabled}
            onClick={() => onChange(p.farmerId)}>
            <strong>{name}</strong>
            <span>{crop} · {place}</span>
          </button>
        );
      })}
    </div>
  );
}
