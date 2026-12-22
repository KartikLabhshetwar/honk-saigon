/** Sends every www.honksaigon.fun request to the same path on https://honksaigon.fun. */
export default {
  fetch(request) {
    const url = new URL(request.url);
    url.protocol = 'https:';
    url.hostname = 'honksaigon.fun';
    url.port = '';
    return Response.redirect(url.href, 301);
  },
};
