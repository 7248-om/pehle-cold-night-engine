# Pehle farmer walkthrough

[Watch the narrated farm replay](Pehle-farm.mp4). The video uses nine screen captures from the Sydney demo, synthetic English narration and a Hindi task recording from Amazon Polly. It was recorded before the offline readiness label was added.

| Video time | Reproduce the scene |
|---|---|
| 0:00 | Start the English demo as Sita with a fresh forecast-driven replay. |
| 0:10 | Open the warning for two fields. Choose **See what to do**. |
| 0:20 | Keep three people, two hours each and a pump from 1 to 7 AM. |
| 0:29 | Choose **Make my plan**. The potato cover deadline is 2 AM. |
| 0:40 | In the production build, wait for offline readiness, disconnect and play the cached Hindi task. Reconnect without recording completion so the original task can still be revised. |
| 0:52 | Use **Demo** to advance to midnight. The earlier deadline leaves three work hours for a four-hour job. Compare both schedules. |
| 1:05 | Choose **Use the new plan**. The proposed irrigation run fits the pump interval. The forecast ends at 5 AM. |
| 1:17 | Advance to 8 AM. Record the simulated task and field observations. |
| 1:27 | Open the developer section in the footer and choose **Show AWS calls**. The trace shows the responding Lambda container’s operations. |

These are synthetic inputs. The thresholds and timing require local agronomic review.
