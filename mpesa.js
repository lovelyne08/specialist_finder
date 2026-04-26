const axios = require("axios");

const getAccessToken = async () => {
  const consumerKey = "YOUR_KEY";
  const consumerSecret = "YOUR_SECRET";

  const auth = Buffer.from(`${consumerKey}:${consumerSecret}`).toString("base64");

  const response = await axios.get(
    "https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials",
    {
      headers: {
        Authorization: `Basic ${auth}`,
      },
    }
  );

  return response.data.access_token;
};

module.exports = getAccessToken;