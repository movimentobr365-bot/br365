
window.__radarPushModuleReady = false;

(async () => {
  const status = document.getElementById("pushStatus");

  const setStatus = (message, error = false) => {
    if (!status) return;
    status.textContent = message;
    status.style.color = error ? "#a12622" : "";
  };

  try {
    const [appSdk, authSdk, firestoreSdk, messagingSdk] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js"),
      import("https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js"),
      import("https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging.js")
    ]);

    const { initializeApp } = appSdk;
    const { getAuth, signInAnonymously, onAuthStateChanged } = authSdk;

    const {
      getFirestore,
      doc,
      writeBatch,
      deleteDoc,
      updateDoc,
      getDoc,
      serverTimestamp
    } = firestoreSdk;

    const {
      getMessaging,
      isSupported,
      onRegistered,
      register,
      unregister,
      onMessage
    } = messagingSdk;

    const firebaseConfig = {
      apiKey: "AIzaSyDIBf6TH4OZPGaOQqVhfOxu--u41QAy7Wc",
      authDomain: "radar-br-365.firebaseapp.com",
      projectId: "radar-br-365",
      storageBucket: "radar-br-365.firebasestorage.app",
      messagingSenderId: "779247236992",
      appId: "1:779247236992:web:cb745ebc4e14c075b8b365"
    };

    const VAPID_PUBLIC_KEY =
      "BCnAzMogcWV_W44x9n8AyfS91ONBO_AjdboIy37QPW5uv2j3ne39NRq7lm5ldNZKwUrLDutfKe0MbCGBXtAMWJA";

    const SITE_URL =
      "https://www.movimentobr365.com.br/#painel";

    const app = initializeApp(firebaseConfig);
    const auth = getAuth(app);
    const db = getFirestore(app);

    const form = document.getElementById("formPush");
    const enableButton = document.getElementById("ativarPush");
    const disableButton = document.getElementById("desativarPush");
    const deleteContactButton = document.getElementById("excluirContato");

    const profileRadios = [
      ...document.querySelectorAll('input[name="perfil"]')
    ];

    const companyWrap =
      document.getElementById("pushJuridicaWrap");

    const companyNameInput =
      document.getElementById("pushEmpresa");
    const companyTypeInput = document.getElementById("pushCompanyType");
    const activityInput = document.getElementById("pushActivity");
    const preferenceInputs = {
      notifyAccidents: document.getElementById("notifyAccidents"),
      notifyRadarUpdates: document.getElementById("notifyRadarUpdates"),
      notifyMovement: document.getElementById("notifyMovement")
    };

    let currentMessaging = null;
    let currentRegistration = null;
    let foregroundUnsubscribe = null;

    function selectedProfile() {
      return form?.querySelector(
        'input[name="perfil"]:checked'
      )?.value || "";
    }

    function updateProfileFields() {
      const isCompany =
        selectedProfile() === "Pessoa jurídica";

      if (companyWrap) {
        companyWrap.hidden = !isCompany;
      }

      if (companyNameInput) companyNameInput.required = isCompany;
      if (companyTypeInput) companyTypeInput.required = isCompany;
      if (activityInput) activityInput.required = isCompany;
      if (!isCompany) {
        if (companyNameInput) companyNameInput.value = "";
        if (companyTypeInput) companyTypeInput.value = "";
        if (activityInput) activityInput.value = "";
      }
    }

    profileRadios.forEach((radio) => {
      radio.addEventListener("change", updateProfileFields);
    });

    function normalizedBrazilianPhone(value) {
      let digits = String(value || "").replace(/\D/g, "");

      if (digits.length === 10 || digits.length === 11) {
        digits = "55" + digits;
      }

      if (digits.length !== 12 && digits.length !== 13) {
        throw new Error("Informe um WhatsApp válido com DDD.");
      }

      return "+" + digits;
    }

    function isIOS() {
      return /iPad|iPhone|iPod/.test(navigator.userAgent)
        || (
          navigator.platform === "MacIntel"
          && navigator.maxTouchPoints > 1
        );
    }

    function isStandalone() {
      return window.matchMedia("(display-mode: standalone)").matches
        || window.navigator.standalone === true;
    }

    async function getAnonymousUser() {
      if (auth.currentUser) {
        return auth.currentUser;
      }

      const result = await signInAnonymously(auth);
      return result.user;
    }

    function notificationOptions(data = {}) {
      return {
        body: data.body ||
          "Um novo acidente foi registrado na BR-365. Toque para conferir.",

        icon: "icones/icone-192.png",
        badge: "icones/icone-192.png",

        tag: data.tag ||
          ("radar-br365-" + (data.id || Date.now())),

        renotify: false,

        data: {
          title: data.title || "🚨 Novo acidente na BR-365",
          body: data.body || "Um novo acidente foi registrado na BR-365.",
          accidentId: /^(prf|imp|epr)-/.test(String(data.id || "")) ? data.id : "",
          url: data.url || ""
        }
      };
    }

    // Com o Radar aberto na tela, o aviso precisa ser mostrado por aqui.
    function listenForeground(messaging, registration) {
      currentMessaging = messaging;
      currentRegistration = registration;
      if (foregroundUnsubscribe) return;
      foregroundUnsubscribe = onMessage(messaging, async (payload) => {
        const messageData = { ...(payload.notification || {}), ...(payload.data || {}) };
        await currentRegistration?.showNotification(
          messageData.title || "🚨 Novo acidente na BR-365",
          notificationOptions(messageData)
        );
      });
    }

    // Boas-vindas na hora, no próprio aparelho (não depende do servidor).
    async function showWelcome(registration, name) {
      const firstName = String(name || "participante").trim().split(/\s+/)[0].slice(0, 60);
      await registration.showNotification("👋 Bem-vindo ao Radar BR-365!", notificationOptions({
        title: "👋 Bem-vindo ao Radar BR-365!",
        body: "Olá, " + firstName + "! Seu cadastro foi concluído. Você receberá os alertas que escolheu. Obrigado por fazer parte deste movimento!",
        tag: "radar-br365-boas-vindas",
        url: SITE_URL
      }));
    }

    async function registerDeviceAndSave(
      data,
      user,
      messaging,
      registration
    ) {
      return new Promise((resolve, reject) => {
        let completed = false;
        let unsubscribe = () => {};

        const finish = (error, fid) => {
          if (completed) return;

          completed = true;
          clearTimeout(timer);
          unsubscribe();

          if (error) {
            reject(error);
          } else {
            resolve(fid);
          }
        };

        const timer = setTimeout(() => {
          finish(
            new Error(
              "O Firebase não confirmou a inscrição deste celular. Tente novamente."
            )
          );
        }, 30000);

        unsubscribe = onRegistered(messaging, async (fid) => {
          try {
            const batch = writeBatch(db);
            const contactRef = doc(db, "contacts", user.uid);
            const existingContact = await getDoc(contactRef);

            // Preserva a data original; cria createdAt para registros legados sem esse campo.
            const createdAt = existingContact.exists()
              ? (existingContact.data().createdAt || serverTimestamp())
              : serverTimestamp();

            // Base de contatos autorizados.
            batch.set(contactRef, {
              name: data.name,
              createdAt,
              phone: data.phone,
              profile: data.profile,
              companyName: data.companyName,

              // Compatibilidade com as regras atuais do Firestore.
              // Esses campos não aparecem no formulário.
              companyType: data.companyType,
              activity: data.activity,
              audience: data.audience,
              notifyAccidents: data.notifyAccidents,
              notifyRadarUpdates: data.notifyRadarUpdates,
              notifyMovement: data.notifyMovement,
              contactConsent: true,
              pushConsent: true,
              status: "ativo",
              unsubscribedAt: null,
              futureCommunicationsConsent: false,
              futureCommunicationsConsentAt: null,
              updatedAt: serverTimestamp()
            }, { merge: true });

            // Cadastro técnico do dispositivo para receber push.
            batch.set(doc(db, "pushSubscriptions", user.uid), {
              fid: fid,
              platform: "web",
              pushConsent: true,
              notifyAccidents: data.notifyAccidents,
              notifyRadarUpdates: data.notifyRadarUpdates,
              notifyMovement: data.notifyMovement,
              updatedAt: serverTimestamp()
            });

            await batch.commit();

            finish(null, fid);

          } catch (error) {
            finish(error);
          }
        });

        register(messaging, {
          vapidKey: VAPID_PUBLIC_KEY,
          serviceWorkerRegistration: registration
        }).catch((error) => finish(error));
      });
    }

    // Restaura o estado do cadastro quando a pessoa volta ao Radar.
onAuthStateChanged(auth, async (user) => {
  if (!user) return;
  try {
    const refs = await Promise.all([getDoc(doc(db, "contacts", user.uid)), getDoc(doc(db, "pushSubscriptions", user.uid))]);
    if (!refs[0].exists()) return;
    const contact = refs[0].data();
    const subscription = refs[1].exists() ? refs[1].data() : null;
    const active = !!(subscription && subscription.pushConsent === true && subscription.platform === "web" && subscription.fid && contact.status !== "descadastrado");
    if (document.getElementById("pushNome") && contact.name) document.getElementById("pushNome").value = contact.name;
    if (document.getElementById("pushTelefone") && contact.phone) document.getElementById("pushTelefone").value = contact.phone;
    if (enableButton) { enableButton.disabled = active; enableButton.textContent = active ? "✅ Cadastro ativo neste celular" : "🔔 Cadastrar e ativar alertas neste celular"; }
    if (disableButton) disableButton.hidden = !active;
    if (deleteContactButton) deleteContactButton.hidden = false;
    if (active && "Notification" in window && Notification.permission === "granted") {
      isSupported().then(async (ok) => {
        if (ok) listenForeground(getMessaging(app), await navigator.serviceWorker.ready);
      }).catch(() => {});
    }
    if (active) setStatus("Este celular já está cadastrado. Você pode descadastrar dos alertas quando quiser.");
    else if (contact.status === "descadastrado") setStatus("Seu descadastro está registrado. Seu cadastro permanece no histórico do Radar.");
  } catch (error) { console.error("Falha ao restaurar o cadastro:", error); }
});


// Cadastro do participante.
    form?.addEventListener("submit", async (event) => {
      event.preventDefault();

      if (!form.reportValidity()) {
        return;
      }

      const contactConsent =
        document.getElementById("contactConsent");

      if (!contactConsent?.checked) {
        setStatus(
          "Marque a autorização para concluir o cadastro.",
          true
        );
        return;
      }

      const originalText = enableButton.textContent;

      enableButton.disabled = true;
      enableButton.textContent = "Solicitando autorização...";

      try {
        const hasNotificationApi = "Notification" in window;
        const hasServiceWorkerApi = "serviceWorker" in navigator;
        const isSecurePage = window.isSecureContext === true;

        if (!isSecurePage || !hasNotificationApi || !hasServiceWorkerApi) {
          const missing = [];
          if (!isSecurePage) missing.push("conexão HTTPS segura");
          if (!hasNotificationApi) missing.push("API de notificações");
          if (!hasServiceWorkerApi) missing.push("Service Worker");

          const iPhoneHint = isIOS()
            ? " No iPhone, abra o Radar pelo ícone instalado na Tela de Início; uma aba normal do Safari não oferece Web Push."
            : " Abra o Radar em um navegador atualizado, fora de navegadores internos de redes sociais.";

          throw new Error(
            "O Radar está aberto em um modo que não permite notificações push. Recurso(s) ausente(s): "
            + missing.join(", ")
            + "."
            + iPhoneHint
          );
        }

        if (isIOS() && !isStandalone()) {
          throw new Error(
            "No iPhone, adicione primeiro o site à Tela de Início, abra pelo ícone e tente novamente."
          );
        }

        const profile = selectedProfile();

        if (!profile) {
          throw new Error(
            "Selecione pessoa física ou pessoa jurídica."
          );
        }

        const audience =
          form.querySelector('input[name="audiencia"]:checked')?.value || "Pessoa";
        const notifyAccidents = !!preferenceInputs.notifyAccidents?.checked;
        const notifyRadarUpdates = !!preferenceInputs.notifyRadarUpdates?.checked;
        const notifyMovement = !!preferenceInputs.notifyMovement?.checked;

        if (!notifyAccidents && !notifyRadarUpdates && !notifyMovement) {
          throw new Error("Selecione pelo menos um tipo de aviso para receber.");
        }

        const isCompany = profile === "Pessoa jurídica";
        const data = {
          name: document.getElementById("pushNome").value.trim(),
          phone: normalizedBrazilianPhone(document.getElementById("pushTelefone").value),
          profile,
          audience,
          companyName: isCompany ? companyNameInput.value.trim() : "",
          companyType: isCompany ? companyTypeInput.value.trim() : "",
          activity: isCompany ? activityInput.value.trim() : "",
          notifyAccidents,
          notifyRadarUpdates,
          notifyMovement,
          futureCommunicationsConsent: false
        };

        if (!data.name) {
          throw new Error("Informe seu nome.");
        }

        // IMPORTANTE NO IOS:
        // Solicitar a permissão imediatamente dentro do toque do usuário.
        // Não colocar nenhum await antes desta chamada.
        setStatus(
          "Aguardando a autorização de notificações do celular..."
        );

        const permissionPromise =
          Notification.permission === "granted"
            ? Promise.resolve("granted")
            : Notification.requestPermission();

        const permission = await permissionPromise;

        if (permission !== "granted") {
          if (permission === "denied") {
            throw new Error(
              isIOS()
                ? "As notificações estão bloqueadas para este aplicativo. Verifique os Ajustes do iPhone e tente novamente."
                : "As notificações estão bloqueadas para este site. Toque no cadeado ao lado do endereço, libere as notificações e tente novamente."
            );
          }

          throw new Error(
            isIOS()
              ? "O iPhone não confirmou a autorização. Abra o Radar pelo ícone da Tela de Início e toque novamente em Cadastrar e ativar alertas."
              : "A autorização não foi confirmada. Toque novamente em Cadastrar e ativar alertas e escolha Permitir."
          );
        }

        enableButton.textContent = "Preparando os alertas...";

        if (!(await isSupported())) {
          const missing = [];
          const has = (condition, label) => {
            if (!condition) missing.push(label);
          };

          has(typeof indexedDB !== "undefined", "IndexedDB");
          has(
            typeof navigator !== "undefined" && navigator.cookieEnabled,
            "cookies do navegador"
          );
          has(
            typeof navigator !== "undefined" && "serviceWorker" in navigator,
            "Service Worker"
          );
          has("PushManager" in window, "Push API (PushManager)");
          has("Notification" in window, "Notification API");
          has("fetch" in window, "Fetch API");
          has(
            typeof ServiceWorkerRegistration !== "undefined"
              && ServiceWorkerRegistration.prototype.hasOwnProperty("showNotification"),
            "ServiceWorkerRegistration.showNotification"
          );
          has(
            typeof PushSubscription !== "undefined"
              && PushSubscription.prototype.hasOwnProperty("getKey"),
            "PushSubscription.getKey"
          );

          let indexedDbOpenable = false;

          if (typeof indexedDB !== "undefined") {
            indexedDbOpenable = await new Promise((resolve) => {
              const dbName = "__radar_fcm_support_check__";

              try {
                const request = indexedDB.open(dbName, 1);

                request.onerror = () => resolve(false);
                request.onblocked = () => resolve(false);

                request.onsuccess = () => {
                  request.result.close();

                  const cleanup = indexedDB.deleteDatabase(dbName);
                  cleanup.onsuccess = () => resolve(true);
                  cleanup.onerror = () => resolve(true);
                  cleanup.onblocked = () => resolve(true);
                };
              } catch (_) {
                resolve(false);
              }
            });
          }

          has(indexedDbOpenable, "abertura do IndexedDB");

          const details = missing.length
            ? missing.join(", ")
            : "uma verificação interna do Firebase (IndexedDB/cookies)";
          const mode = isStandalone()
            ? "aplicativo da Tela de Início"
            : "aba do navegador";
          const secure = window.isSecureContext ? "HTTPS ativo" : "HTTPS não detectado";
          const platformHint = isIOS()
            ? "No iPhone, o Web Push só funciona depois de adicionar o site à Tela de Início e abrir pelo ícone (iOS 16.4 ou superior)."
            : "No Android e computador não é necessário instalar o Radar: tente no Chrome ou Edge atualizado, fora do navegador interno do WhatsApp ou Instagram.";

          throw new Error(
            "O navegador abriu o Radar em "
            + mode
            + " ("
            + secure
            + "), mas o Firebase Messaging não validou: "
            + details
            + ". "
            + platformHint
          );
        }

        const user = await getAnonymousUser();

        const registration =
          await navigator.serviceWorker.ready;

        const messaging = getMessaging(app);

        await registerDeviceAndSave(
          data,
          user,
          messaging,
          registration
        );

        listenForeground(messaging, registration);
        showWelcome(registration, data.name).catch((error) => console.warn("Boas-vindas não exibidas:", error));

        enableButton.textContent = "✅ Cadastro concluído";
        enableButton.disabled = true;

        disableButton.hidden = false;

        if (deleteContactButton) {
          deleteContactButton.hidden = false;
        }
        const avisos = [
          data.notifyAccidents && "acidentes",
          data.notifyRadarUpdates && "atualizações do Radar",
          data.notifyMovement && "novidades de O Movimento"
        ].filter(Boolean).join(", ");
        setStatus("Cadastro concluído! Este celular receberá: " + avisos + ".");

      } catch (error) {
        console.error(
          "Falha ao ativar alertas do RADAR BR-365:",
          error
        );

        setStatus(
          error?.message ||
            "Não foi possível concluir o cadastro. Tente novamente.",
          true
        );

        enableButton.textContent = originalText;
        enableButton.disabled = false;
      }
    });

    // Descadastrar dos alertas e manter o registro histórico do contato.
    disableButton?.addEventListener("click", async () => {
      const confirmed = window.confirm(
        "Deseja cancelar os alertas deste dispositivo? Seu cadastro ficará marcado como descadastrado e continuará no histórico do Radar."
      );
      if (!confirmed) return;
      disableButton.disabled = true;
      try {
        const user = await getAnonymousUser();
        const messaging = currentMessaging || getMessaging(app);
        await unregister(messaging).catch(() => {});
        const batch = writeBatch(db);
        batch.delete(doc(db, "pushSubscriptions", user.uid));
        batch.update(doc(db, "contacts", user.uid), {
          status: "descadastrado",
          pushConsent: false,
          unsubscribedAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        await batch.commit();
        enableButton.disabled = false;
        enableButton.textContent = "🔔 Cadastrar e ativar alertas neste celular";
        disableButton.hidden = true;
        setStatus("Descadastro concluído. Os alertas foram interrompidos e seu cadastro permanece no histórico do Radar. ");
      } catch (error) {
        console.error("Falha ao descadastrar alertas:", error);
        setStatus("Não foi possível concluir o descadastro. Tente novamente.", true);
      } finally {
        disableButton.disabled = false;
      }
    });

    // Pedido separado de exclusão dos dados pessoais.
    deleteContactButton?.addEventListener("click", async () => {
      const confirmed = window.confirm(
        "Deseja solicitar a exclusão dos seus dados pessoais do Radar? Isso também cancela os alertas deste dispositivo."
      );
      if (!confirmed) return;
      deleteContactButton.disabled = true;
      try {
        const user = await getAnonymousUser();
        const messaging = currentMessaging || getMessaging(app);
        await unregister(messaging).catch(() => {});
        const batch = writeBatch(db);
        batch.delete(doc(db, "pushSubscriptions", user.uid));
        batch.delete(doc(db, "contacts", user.uid));
        await batch.commit();
        enableButton.disabled = false;
        enableButton.textContent = "🔔 Cadastrar e ativar alertas neste celular";
        disableButton.hidden = true;
        deleteContactButton.hidden = true;
        setStatus("Seus dados pessoais foram excluídos da base e os alertas deste dispositivo foram cancelados.");
      } catch (error) {
        console.error("Falha ao excluir cadastro:", error);
        setStatus("Não foi possível excluir o cadastro. Tente novamente.", true);
      } finally {
        deleteContactButton.disabled = false;
      }
    });

    window.__radarPushModuleReady = true;

    // Não apaga a mensagem de quem já está cadastrado.
    if (!enableButton?.disabled && !/cadastr/i.test(status?.textContent || "")) setStatus(
      "Formulário pronto. Preencha seus dados e marque a autorização para ativar os alertas."
    );

  } catch (error) {
    console.error(
      "Erro ao carregar a integração do RADAR BR-365:",
      error
    );

    window.__radarPushModuleReady = false;

    setStatus(
      "Falha ao carregar o Firebase: "
      + (error?.message || "erro desconhecido")
      + ". Seus dados não foram enviados.",
      true
    );
  }
})();
