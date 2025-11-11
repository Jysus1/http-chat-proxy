const BASE = "http://localhost:3000/api";

document.getElementById("btn-create").onclick = async () => {
  const name = document.getElementById("group-name").value.trim();
  const members = document.getElementById("group-members").value.split(",").map(s => s.trim()).filter(Boolean);
  
  if (!name || members.length === 0) {
    document.getElementById("out-create").textContent = "Error: Group name and at least one member required";
    return;
  }

  try {
    const res = await fetch(`${BASE}/groups`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, members })
    });
    const text = await res.text();
    document.getElementById("out-create").textContent = text;
  } catch (error) {
    document.getElementById("out-create").textContent = `Error: ${error.message}`;
  }
};

document.getElementById("btn-send").onclick = async () => {
  const from = document.getElementById("from").value.trim();
  const toUser = document.getElementById("to-user").value.trim();
  const toGroup = document.getElementById("to-group").value.trim();
  const text = document.getElementById("text").value;

  if (!from || !text || (!toUser && !toGroup)) {
    document.getElementById("out-send").textContent = "Error: From, text, and either toUser or toGroup required";
    return;
  }

  const body = toGroup
    ? { from, toGroup, text }
    : { from, toUser, text };

  try {
    const res = await fetch(`${BASE}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const text = await res.text();
    document.getElementById("out-send").textContent = text;
  } catch (error) {
    document.getElementById("out-send").textContent = `Error: ${error.message}`;
  }
};

document.getElementById("btn-history").onclick = async () => {
  const user = document.getElementById("hist-user").value.trim();
  const group = document.getElementById("hist-group").value.trim();

  if (!user && !group) {
    document.getElementById("out-history").textContent = "Error: Either user or group required";
    return;
  }

  const qs = new URLSearchParams(user ? { user } : { group });
  
  try {
    const res = await fetch(`${BASE}/history?` + qs.toString());
    const text = await res.text();
    document.getElementById("out-history").textContent = text;
  } catch (error) {
    document.getElementById("out-history").textContent = `Error: ${error.message}`;
  }
};

