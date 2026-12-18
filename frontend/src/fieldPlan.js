export const hour = iso => iso.slice(11, 16);
export const money = value => "₹" + value.toLocaleString("en-IN");
export const schedule = run => run ? hour(run.start) + "–" + hour(run.stop) + " IST · " + run.hours + " h" : "No action needed";
export const fraction = (used, limit) => limit ? Math.min(1, used / limit) : 0;
