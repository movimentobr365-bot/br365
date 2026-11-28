const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();
const db = getFirestore();
const messaging = getMessaging();
const SITE_URL = "https://www.movimentobr365.com.br/#painel";

exports.notifyNewRadarRegistration = onDocumentWritten(
  { document: "contacts/{uid}", region: "southamerica-east1", retry: true },
  async (event) => {
    const before = event.data?.before;
    const after = event.data?.after;
    if (!after?.exists) return;

    const person = after.data() || {};
    const previous = before?.exists ? before.data() || {} : {};
    if (person.status !== "ativo" || person.contactConsent !== true ||
        person.pushConsent !== true) return;

    // O cadastro e a assinatura push são gravados no mesmo batch pelo site.
    const activation = person.updatedAt || person.createdAt;
    const previousActivation = previous.updatedAt || previous.createdAt;
    if (!activation || typeof activation.toMillis !== "function") return;
    if (before?.exists && previous.status === "ativo" &&
        previous.pushConsent === true &&
        previousActivation?.toMillis?.() === activation.toMillis()) return;

    const uid = event.params.uid;
    const activationMillis = activation.toMillis();
    const eventRef = db.collection("registrationNotificationEvents")
      .doc(uid + "_" + activationMillis);

    // Evita concorrência e permite retomar somente os destinos que falharam.
    const shouldProcess = await db.runTransaction(async (tx) => {
      const snap = await tx.get(eventRef);
      const state = snap.exists ? snap.data() : {};
      if (state.adminSent === true && state.welcomeSent === true) return false;
      const lastAttempt = state.processingAt?.toMillis?.() || 0;
      if (state.status === "processing" && Date.now() - lastAttempt < 60000) return false;
      tx.set(eventRef, {
        uid,
        activationMillis,
        status: "processing",
        processingAt: FieldValue.serverTimestamp(),
        createdAt: state.createdAt || FieldValue.serverTimestamp()
      }, { merge: true });
      return true;
    });
    if (!shouldProcess) return;

    const [subscriptionSnap, adminSnap, eventSnap] = await Promise.all([
      db.collection("pushSubscriptions").doc(uid).get(),
      db.collection("adminSettings").doc("primary").get(),
      eventRef.get()
    ]);
    const subscription = subscriptionSnap.exists ? subscriptionSnap.data() : {};
    const admin = adminSnap.exists ? adminSnap.data() : {};
    const saved = eventSnap.exists ? eventSnap.data() : {};
    const firstName = String(person.name || "participante").trim().split(/\s+/)[0].slice(0, 60);

    const send = async (token, title, body, id, link = SITE_URL) => messaging.send({
      token,
      notification: { title, body },
      data: { title, body, id, tag: "radar-br365-" + id, url: link },
      webpush: { fcmOptions: { link } }
    });

    const errors = [];
    let adminSent = saved.adminSent === true;
    let welcomeSent = saved.welcomeSent === true;

    if (!adminSent) {
      if (!admin.fid) {
        errors.push("Dispositivo administrador não configurado em adminSettings/primary.");
      } else {
        try {
          await send(
            admin.fid,
            "👤 Novo cadastro no Radar BR-365",
            "Um novo participante concluiu o cadastro: " + firstName + ".",
            "cadastro-" + uid + "-" + activationMillis
          );
          adminSent = true;
          await eventRef.set({ adminSent: true, adminAcceptedAt: FieldValue.serverTimestamp() }, { merge: true });
        } catch (error) {
          errors.push("admin: " + (error.code || error.message));
        }
      }
    }

    if (!welcomeSent) {
      if (!subscription.fid || subscription.platform !== "web" ||
          subscription.pushConsent !== true) {
        errors.push("Assinatura push do participante não encontrada ou inativa.");
      } else {
        try {
          await send(
            subscription.fid,
            "👋 Bem-vindo ao Radar BR-365!",
            "Olá, " + firstName + "! Seu cadastro foi concluído. Você receberá os avisos que escolheu. Obrigado por fazer parte deste movimento!",
            "boas-vindas-" + uid + "-" + activationMillis
          );
          welcomeSent = true;
          await eventRef.set({ welcomeSent: true, welcomeAcceptedAt: FieldValue.serverTimestamp() }, { merge: true });
        } catch (error) {
          errors.push("participante: " + (error.code || error.message));
        }
      }
    }

    await eventRef.set({
      adminSent,
      welcomeSent,
      errors,
      status: adminSent && welcomeSent ? "sent" : "pending",
      completedAt: FieldValue.serverTimestamp()
    }, { merge: true });

    // Solicita retry automático quando um dos dois destinos ainda não recebeu aceite do FCM.
    if (!adminSent || !welcomeSent) {
      throw new Error("Notificações de cadastro pendentes: " + errors.join(" | "));
    }
  }
);
