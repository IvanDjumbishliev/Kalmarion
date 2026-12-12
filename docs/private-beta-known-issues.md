# Private beta known issues

- No production host, public origin, TLS proxy, or external infrastructure has been provisioned or tested. Hosting, DNS, certificates, and accounts remain the operator's responsibility.
- Browser automation uses isolated sessions on one machine. The local SSE stream was interrupted and observed reconnecting, but real cross-device/network and production-proxy behavior still needs physical testing.
- Accounts use username and password only. There is no email verification or self-service password recovery; plan a support process for locked-out players.
- Username reports are stored for moderator review, without a reporter-facing status or notification. Keep a trusted moderator available during the beta.
- Backups and expired-room/rate-limit cleanup are manual. Schedule protected off-host backups and periodically rehearse restoration before inviting players.
- No load, failover, or multi-instance capacity test has been run. Begin with a small invite list and monitor PostgreSQL connections and active SSE streams.
