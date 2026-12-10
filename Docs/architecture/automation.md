# Application automation

Three modes are stored on preferences and on each application.

| Mode | Behavior |
| --- | --- |
| Manual | Prepare materials. The user submits on the employer site. HuntO does not POST. |
| Assisted | Prepare materials and leave the application in `pending_review` until the user confirms. |
| Authorized automation | The worker may submit when `authorizeAutoSubmit` is true, the platform is allowed, and the server allows live apply. |

Greenhouse is the only write adapter. The public job board can be read without a key. Creating an application requires the employer’s board API key (HTTP Basic). HuntO does not have a general applicant token that works across companies.

A submit attempt:

1. Refuses closed or expired jobs.
2. Refuses a second platform-confirmed application for the same user and job.
3. Stops when a required field is sensitive, unknown, or a legal declaration the user did not authorize.
4. POSTs only when `HUNTO_ALLOW_LIVE_APPLY=true` and the key is present.
5. Sets `submissionStatus` to `platform_confirmed` only after a 2xx body that is not an error.
6. Otherwise records `application_failed` or `pending_review` and the message. It never stores success on a timeout or a 4xx.

Daily limits count platform-confirmed submissions. A user who sets status to Applied gets `user_confirmed`, which is a separate count.

Tests mock `fetch`. They never call a real employer.
