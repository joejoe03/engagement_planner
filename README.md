# Engagement Planner

## 3D seating

The **3D seating** page shows the seating plan inside the venue (Tia Vie, Oro Plaza). It uses the same plans, tables
and seats as the **Seating plan** page. Where tables stand is shared by every plan of an event.

- The venue is drawn in code from drone and satellite pictures: `frontend/src/features/seating3d/scene/venue.ts`.
  Every event shows this same venue. Sizes are approximate.
- `scene/venuePlan.ts` holds the measurements of the fixed parts, where tables cannot stand. `backend/seating/layout.py`
  holds the spots given to new tables: keep the two in step.
- Guests are seated at a table, not a chair. The server picks a chair for the picture and keeps it.

## Invitations and WhatsApp

Each adult guest has a personal link (`/invite/<token>`). Opening it never answers for them; they answer
(and may change or cancel) until the event starts. A household's representative also answers for its children.

WhatsApp messages are sent through [WaSender](https://wasenderapi.com), each from the sending admin's own number.
Every admin connects their number on the **WhatsApp** page (the session API key is stored encrypted).

Sending is done by one background sender, at most 10 messages a minute per number. While you develop
(`DJANGO_DEBUG=True`) `python manage.py runserver` starts it by itself, so there is nothing else to run.

In production run the sender as its own service instead, so it keeps going when the web server restarts:

```bash
cd backend
python manage.py send_messages        # leave it running; only one sender can be active at a time
```

Settings (all optional in development, see `backend/config/settings.py`):

| Variable | Meaning |
| --- | --- |
| `PUBLIC_BASE_URL` | Address guests open links on (the frontend). Default `http://localhost:5173`. Links embed it. |
| `WHATSAPP_ENCRYPTION_KEY` | Long random string that encrypts stored WhatsApp keys. Set it in production; if it changes, admins must reconnect. |
| `WHATSAPP_AUTO_SEND` | `True` makes `runserver` send messages itself. Defaults to the value of `DJANGO_DEBUG`. |
| `WASENDER_BASE_URL` | Default `https://www.wasenderapi.com`. |

`DJANGO_SECRET_KEY` also derives every invitation token: changing it invalidates all links already sent.
