// Simulated phone-keypad menu for farmers without a smartphone (T4.2).
// Key 1 uses the same idempotent confirmation as the Done button. Nothing is dialled.
export const IVR_PROMPT = "पाले की सलाह सुन ली हो तो 1 दबाएँ। सलाह दोबारा सुनने के लिए 2 दबाएँ।";
export const IVR_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

export function ivrKey(key, { confirmed = false, expired = false } = {}) {
  if (key === "1") {
    if (confirmed) return { action: "none", message: "पुष्टि पहले ही दर्ज है।" };
    if (expired) return { action: "none", message: "सलाह देखने का समय समाप्त हो गया।" };
    return { action: "confirm", message: "धन्यवाद। आपकी पुष्टि दर्ज की जा रही है।" };
  }
  if (key === "2") return { action: "repeat", message: "सलाह दोबारा सुनाई जा रही है।" };
  return { action: "none", message: `${key} इस मेनू में नहीं है। ${IVR_PROMPT}` };
}
