const express = require("express");
const cors = require("cors");
const mysql = require("mysql2");
const axios = require("axios");

const app = express();

app.use(cors());
app.use(express.json());

console.log("SERVER STARTING...");


// ================= DATABASE =================
const db = mysql.createConnection({
  host: "localhost",
  user: "root",
  password: "",
  database: "specialist_finder"
});

db.connect((err) => {
  if (err) {
    console.error("DB error:", err);
  } else {
    console.log("MySQL connected");
  }
});


// ================= HELPERS =================
function getTimestamp() {
  const date = new Date();

  return (
    date.getFullYear() +
    ("0" + (date.getMonth() + 1)).slice(-2) +
    ("0" + date.getDate()).slice(-2) +
    ("0" + date.getHours()).slice(-2) +
    ("0" + date.getMinutes()).slice(-2) +
    ("0" + date.getSeconds()).slice(-2)
  );
}

function formatPhone(phone) {
  if (phone.startsWith("07")) {
    return "254" + phone.slice(1);
  }
  if (phone.startsWith("+254")) {
    return phone.replace("+", "");
  }
  return phone;
}


// ================= TEST ROUTE =================
app.get("/", (req, res) => {
  res.send("Backend running...");
});


// ================= SEARCH API =================
app.get("/search", (req, res) => {
  const { specialist = "", location = "" } = req.query;

  const sql = `
    SELECT h.name, h.location, s.specialist, s.day, s.time
    FROM schedules s
    JOIN hospitals h ON s.hospital_id = h.id
    WHERE s.specialist LIKE ? AND h.location LIKE ?
  `;

  db.query(
    sql,
    [`%${specialist}%`, `%${location}%`],
    (err, results) => {
      if (err) {
        console.error("SQL ERROR:", err);
        return res.status(500).send(err);
      }
      res.json(results);
    }
  );
});


// ================= MPESA TOKEN =================
const getAccessToken = async () => {
  const consumerKey = "RD5iHhS4CK8tFIsN7RESOSARdvsN7GYo2AbLAa5qGoF7yFt3";
  const consumerSecret = "BGQGHBdgTTG8FAbO8kLCc3V6Cp1HzmtBCWoNt98zSTXINkck1GZwzmjLUdpSkFbp";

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


// ================= STK PUSH =================
app.post("/pay", async (req, res) => {
  try {
    const { phone, amount } = req.body;

    const formattedPhone = formatPhone(phone);
    const token = await getAccessToken();

    const timestamp = getTimestamp();

    const shortcode = "174379"; // sandbox
    const passkey = "MTc0Mzc5YmZiMjc5ZjlhYTliZGJjZjE1OGU5N2RkNzFhNDY3Y2QyZTBjODkzMDU5YjEwZjc4ZTZiNzJhZGExZWQyYzkxOTIwMjEwNjI4MDkyNDA4";

    const password = Buffer.from(shortcode + passkey + timestamp).toString("base64");

    const response = await axios.post(
      "https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest",
      {
        BusinessShortCode: shortcode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: "CustomerPayBillOnline",
        Amount: amount,
        PartyA: formattedPhone,
        PartyB: shortcode,
        PhoneNumber: formattedPhone,
        CallBackURL: "https://your-ngrok-url.ngrok.io/api/mpesa/callback",
        AccountReference: "SpecialistFinder",
        TransactionDesc: "Payment"
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    res.json(response.data);

  } catch (err) {
    console.error("MPESA ERROR:", err.response?.data || err.message);
    res.status(500).send("Payment failed");
  }
});


// ================= CALLBACK =================
app.post("/api/mpesa/callback", (req, res) => {
  console.log("M-Pesa Callback:", JSON.stringify(req.body, null, 2));

  try {
    const result = req.body.Body.stkCallback;

    if (result.ResultCode === 0) {
      console.log("✅ Payment successful");

      const items = result.CallbackMetadata.Item;

      const amount = items.find(i => i.Name === "Amount")?.Value;
      const phone = items.find(i => i.Name === "PhoneNumber")?.Value;
      const receipt = items.find(i => i.Name === "MpesaReceiptNumber")?.Value;

      const sql = "INSERT INTO payments (phone, amount, receipt) VALUES (?, ?, ?)";

      db.query(sql, [phone, amount, receipt], (err) => {
        if (err) console.error("DB Save Error:", err);
        else console.log("Payment saved");
      });

    } else {
      console.log("❌ Payment failed");
    }

  } catch (e) {
    console.error("Callback error:", e);
  }

  res.status(200).send("OK");
});


// ================= SERVER =================
app.listen(5000, () => {
  console.log("Server running on port 5000");
});
