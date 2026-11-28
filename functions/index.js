const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();
const db = getFirestore();
const messaging = getMessaging();

exports.notifyNewRadarRegistration = onDocumentWritten(
  { document: "contacts/{uid}", region: "southamerica-east1", retry: true },
  async (event) => {
    const before = event.data?.before;
    const after = event.data?.after;
    if (!after?.exists) return;

    const person = after.data() || {};
    const previous = before?.exists ? before.data() || {} : {};
    const active = person.status === "ativo" &&
      person.contactConsent === true &&
      person.pushConsent === true;
    if (!active) return;

    // Só dispara quando o cadastro é criado ou uma nova ativação é gravada.
    const activation = person.updatedAt || person.createdAt;
    const previousActivation = previous.updatedAt || previous.createdAt;
    if (!activation || typeof activation.toMillis !== "function") return;
    if (before?.exists && previous.status === "ativo" &&
        previous.pushConsent === true &&
        previousActivation?.toMillis?.() === activation.toMillis()) return;

    const uid = event.params.uid;
    const activationId = String(activation.toMillis());
    const eventRef = db.collection("registrationNotificationEvents")
      .doc(uid + "_" + activationId);

    // Reserva o evento antes de enviar para evitar duplicação em retries.
    const reserved = await db.runTransaction(async (tx) => {
      const snap = await tx.get(eventRef);
      if (snap.exists) return false;
      tx.create(eventRef, {
        uid,
        activationMillis: activation.toMillis(),
        status: "processing",
        createdAt: FieldValue.serverTimestamp()
      });
      return true;
    });
    if (!reserved) return;

    const [subscriptionSnap, adminSnap] = await Promise.all([
      db.collection("pushSubscriptions").doc(uid).get(),
      db.collection("adminSettings").doc("primary").get()
    ]);
    const subscription = subscriptionSnap.exists ? subscriptionSnap.data() : {};
    const admin = adminSnap.exists ? adminSnap.data() : {};
    const firstName = String(person.name || "participante").trim().split(/\\s+/)[0].slice(0, 60);
    const results = { adminSent: false, welcomeSent: false, errors: [] };

    const send = async (fid, title, body, id) => messaging.send({
      fid,
      notification: { title, body },
      data: {
        title, body, id,
        tag: "radar-br365-" + id,
        url: "https://www.movimentobr365.com.br/#painel"
      },
      webpush: { fcmOptions: { link: "https://www.movimentobr365.com.br/#painel" } }
    });

    if (admin.fid) {
      try {
        await send(admin.fid, "👤 Novo cadastro no Radar BR-365",
          "Um novo participante concluiu o cadastro: " + firstName + ".",
          "cadastro-" + uid + "-" + activationId);
        results.adminSent = true;
      } catch (error) {
        results.errors.push("admin: " + (error.code || error.message));
      }
    } else {
      results.errors.push("Dispositivo administrador não configurado.");
    }

    if (subscription.fid && subscription.platform === "web" &&
        subscription.pushConsent === true) {
      try {
        await send(subscription.fid, "👋 Bem-vindo ao Radar BR-365!",
          "Olá, " + firstName + "! Seu cadastro foi concluído. Você receberá os avisos que escolheu. Obrigado por fazer parte deste movimento!",
          "boas-vindas-" + uid + "-" + activationId);
        results.welcomeSent = true;
      } catch (error) {
        results.errors.push("participante: " + (error.code || error.message));
      }
    } else {
      results.errors.push("Assinatura push do participante não encontrada ou inativa.");
    }

    await eventRef.set({
      ...results,
      status: results.adminSent || results.welcomeSent ? "sent" : "failed",
      completedAt: FieldValue.serverTimestamp()
    }, { merge: true });
  }
);
