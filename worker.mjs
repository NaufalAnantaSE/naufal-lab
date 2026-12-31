const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === "www.naufalananta.org") {
      url.hostname = "naufalananta.org";
      return Response.redirect(url.toString(), 301);
    }
    return env.ASSETS.fetch(request);
  },
};

export default worker;
