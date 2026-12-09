# Google Cloud setup (later phases)

1. Create a production Google Cloud project and configure the OAuth consent screen with MONO’s privacy policy, terms, support email, and authorized domains.
2. Create a Web application OAuth client. Add `https://your-domain.com/api/integrations/google/callback` and the local development callback URL as authorized redirects.
3. Keep the client secret server-side only. Add it as `GOOGLE_CLIENT_SECRET`; never use `NEXT_PUBLIC_` for secrets.
4. Add scopes progressively: Calendar only when calendar is connected, Gmail only when mail is connected, and Drive only when backups are connected. Plan Google verification before public launch, particularly for Gmail scopes.
5. Configure OAuth test users during development. Production must use the verified consent screen and approved scopes.
