import ZPrefs from "./ZPrefs";

const Server = {
  init() {
    Zotero.Server.Endpoints["/zenotes/dropbox"] = function () {};
    Zotero.Server.Endpoints["/zenotes/dropbox"].prototype = {
      supportedMethods: ["GET", "POST"],
      supportedDataTypes: ["application/json"],
      init: async function (data: any) {
        const code = data.searchParams.get("code");
        if (code) {
          const { access_token, refresh_token } = await Server.tokens(code);
          if (access_token) {
            await ZPrefs.setb("dropbox-access-token", access_token);
            if (refresh_token) await ZPrefs.setb("dropbox-refresh-token", refresh_token);
            return [200, "text/html", "The key was saved successfully. You may close this window."];
          }
        }
        return [200, "text/html", "Dropbox gave no access. Close this window, then try again from Ze Notes."];
      },
    };
    (Zotero.Server as any).init();
  },

  /** What Dropbox gives for the code of the sign-in: a token for some hours, and the one that renews it. Nothing when it refuses. */
  async tokens(code: string): Promise<{ access_token?: string; refresh_token?: string }> {
    const redirectUri = "http://localhost:23119/zenotes/dropbox";
    const clientId = await ZPrefs.getb("dropbox-client-id", "");
    const clientSecret = await ZPrefs.getb("dropbox-client-secret", "");
    const url = "https://api.dropbox.com/oauth2/token";

    const params = new window.URLSearchParams();
    params.append("code", code);
    params.append("grant_type", "authorization_code");
    params.append("redirect_uri", redirectUri);
    params.append("client_id", clientId);
    params.append("client_secret", clientSecret);
    try {
      const response = await window.fetch(url, {
        method: "POST",
        body: params,
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
      });

      if (!response.ok) {
        throw `HTTP error! status: ${response.status}`;
      }
      return ((await response.json()) as any) ?? {};
    } catch (error) {
      Zotero.log("Error fetching access token:" + error);
      return {};
    }
  },
};

export default Server;
