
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

    const typeSelect = document.getElementById("pushTipo");

    const companyWrap =
      document.getElementById("pushJuridicaWrap");

    const companyNameInput =
      document.getElementById("pushEmpresa");
    const stateSelect = document.getElementById("pushEstado");
    const citySelect = document.getElementById("pushCidade");
    const preferenceInputs = {
      notifyAccidents: document.getElementById("notifyAccidents"),
      notifyRadarUpdates: document.getElementById("notifyRadarUpdates"),
      notifyMovement: document.getElementById("notifyMovement")
    };

    const cardTitle = document.getElementById("jaCadastradoTitulo");
    const cardText = document.getElementById("jaCadastradoTexto");
    const cardStatus = document.getElementById("jaCadastradoStatus");
    const card = document.getElementById("jaCadastrado");
    const returnButton = document.getElementById("reativarPush");
    const summary = document.querySelector(".alertas-cadastro-detalhes > summary span");

    // Estado do cadastro neste aparelho: "ativo", "parado" ou "nenhum".
    let cadastroState = "nenhum";
    function setCadastro(state, contact = {}) {
      cadastroState = state;
      const firstName = String(contact.name || "").trim().split(/\s+/)[0].slice(0, 40);
      const hello = firstName ? firstName + ", " : "";
      if (card) card.hidden = state === "nenhum";
      if (form) form.hidden = state !== "nenhum";
      if (form) form.style.setProperty("display", state === "nenhum" ? "grid" : "none", "important");
      if (disableButton) disableButton.hidden = state !== "ativo";
      if (returnButton) returnButton.hidden = state !== "parado";
      const extractButton = document.getElementById("verExtrato");
      if (extractButton) extractButton.hidden = state === "nenhum";
      if (deleteContactButton) deleteContactButton.hidden = state === "nenhum";
      if (summary) summary.textContent = state === "ativo" ? "✅ Alertas ativos" : "Ativar alertas";
      if (state === "ativo" && cardTitle) {
        cardTitle.textContent = "✅ " + hello + (hello ? "este" : "Este") + " celular já tem cadastro";
        cardText.textContent = "Os alertas do Radar BR-365 já estão ativos aqui. Não precisa se cadastrar de novo. Se quiser, você pode parar de receber os alertas.";
      } else if (state === "parado" && cardTitle) {
        cardTitle.textContent = "🔕 " + hello + (hello ? "seus" : "Seus") + " alertas estão parados";
        cardText.textContent = "Seu cadastro continua guardado no Radar BR-365, mas este celular não recebe mais alertas. Você pode voltar quando quiser.";
      }
    }
    returnButton?.addEventListener("click", () => {
      setCadastro("nenhum");
      enableButton.disabled = false;
      enableButton.textContent = "🔔 Voltar a receber alertas";
      setStatus("Confira seus dados, marque a autorização e toque no botão para voltar a receber os alertas.");
    });

    let currentMessaging = null;
    let currentRegistration = null;
    let foregroundUnsubscribe = null;

    // Uma lista só ("Você é"): as opções de empresa, órgão e imprensa trazem o tipo em data-org.
    const orgType = () => typeSelect?.selectedOptions[0]?.dataset.org || "";
    const selectedProfile = () => (orgType() ? "Pessoa jurídica" : "Pessoa física");

    function updateProfileFields() {
      const isOrg = !!orgType();
      if (companyWrap) companyWrap.hidden = !isOrg;
      if (companyNameInput) companyNameInput.required = isOrg;
    }

    // Estado e cidade: lista oficial do IBGE guardada no site; a região da BR-365 vem primeiro.
    const REGION = ["Coromandel", "Guimarânia", "Indianópolis", "Monte Carmelo", "Patos de Minas", "Patrocínio", "São Gonçalo do Abaeté", "Uberlândia", "Varjão de Minas"];
    let cities = null;
    async function loadCities(selected) {
      if (!citySelect || !stateSelect) return;
      try {
        cities = cities || await (await fetch("cidades.json")).json();
        const uf = stateSelect.value;
        const keep = selected || citySelect.value;
        const option = (name) => new Option(name, name);
        citySelect.replaceChildren(new Option("Escolha a cidade", ""));
        if (uf === "MG") {
          const near = document.createElement("optgroup");
          near.label = "Região da BR-365";
          near.append(...REGION.map(option));
          const all = document.createElement("optgroup");
          all.label = "Todas as cidades de MG";
          all.append(...cities.MG.filter((c) => !REGION.includes(c)).map(option));
          citySelect.append(near, all);
        } else {
          citySelect.append(...(cities[uf] || []).map(option));
        }
        citySelect.value = [...citySelect.options].some((o) => o.value === keep) ? keep : "";
      } catch (error) {
        cities = null;
        citySelect.replaceChildren(new Option("Não carregou. Toque para tentar de novo", ""));
      }
    }
    stateSelect?.addEventListener("change", () => loadCities());
    citySelect?.addEventListener("focus", () => { if (!cities) loadCities(); });
    loadCities();

    typeSelect?.addEventListener("change", updateProfileFields);

    // Mostra no título quantos avisos estão marcados.
    function updatePreferenceLabel() {
      const total = Object.values(preferenceInputs).filter((el) => el?.checked).length;
      const title = preferenceInputs.notifyAccidents?.closest("details")?.querySelector("summary");
      if (title) title.textContent = "Avisos que vou receber (" + (total === 3 ? "todos" : total + " de 3") + ")";
    }
    Object.values(preferenceInputs).forEach((el) => el?.addEventListener("change", updatePreferenceLabel));

    function normalizedBrazilianPhone(value) {
      let digits = String(value || "").replace(/\D/g, "");

      if (digits.length === 10 || digits.length === 11) {
        digits = "55" + digits;
      }

      digits = digits.replace(/^550+/, "55");

      // Celular: 55 + DDD válido + 9 + 8 números.
      if (!/^55[1-9][1-9]9\d{8}$/.test(digits)) {
        throw new Error("Informe o número do celular com DDD. Exemplo: (34) 99999-9999.");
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

        icon: "icones/radar-192.png",
        badge: "icones/radar-badge-96.png",

        tag: data.tag ||
          ("radar-br365-" + (data.id || Date.now())),

        renotify: false,

        data: {
          title: data.title || "🚨 Novo acidente na BR-365",
          body: data.body || "Um novo acidente foi registrado na BR-365.",
          accidentId: /^(prf|imp|epr)-/.test(String(data.id || "")) ? data.id : "",
          url: data.url || "",
          extrato: data.extrato === true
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

    // Painel da BR-365 (resumo): contagem total e os 3 últimos acidentes, logo depois das boas-vindas.
    async function showExtract(registration) {
      const D = window.DADOS;
      if (!D || !Array.isArray(D.acidentes)) return;
      const all = D.acidentes.filter((a) => a.km != null && a.data >= D.config.data_manifestacao);
      const sum = (k) => all.reduce((t, a) => t + Number(a[k] || 0), 0);
      const last = [...all].sort((a, b) => (b.data + (b.hora || "")).localeCompare(a.data + (a.hora || ""))).slice(0, 3);
      const plural = (n, one, many) => n + " " + (n === 1 ? one : many);
      const line = (a) => "• " + a.data.slice(8, 10) + "/" + a.data.slice(5, 7) + (a.hora ? " às " + a.hora.slice(0, 5) : "") + ", km " + String(a.km).replace(".", ",") + ": " + (a.tipo || "Acidente") + ", "
        + (a.vitimas_pendente ? "vítimas a confirmar" : a.mortos || a.feridos ? [a.mortos ? plural(a.mortos, "morte", "mortes") : "", a.feridos ? plural(a.feridos, "ferido", "feridos") : ""].filter(Boolean).join(" e ") : "sem vítimas");
      const body = plural(all.length, "acidente", "acidentes") + ", " + plural(sum("mortos"), "morte", "mortes") + " e " + plural(sum("feridos"), "ferido", "feridos") + " desde " + D.config.data_manifestacao.split("-").reverse().join("/") + ".\n" + last.map(line).join("\n");
      await registration.showNotification("📊 Painel da BR-365", notificationOptions({
        title: "📊 Painel da BR-365", body, tag: "radar-br365-extrato", url: SITE_URL, extrato: true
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
              state: data.state,
              city: data.city,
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

            // Reserva o número para este cadastro (um celular, um cadastro) e libera o antigo, se a pessoa trocou.
            const claim = writeBatch(db);
            claim.set(doc(db, "phones", data.phone), { uid: user.uid, em: serverTimestamp() });
            await claim.commit().catch((error) => console.warn("Número não reservado:", error?.code || error));
            const oldPhone = existingContact.exists() ? existingContact.data().phone : "";
            if (oldPhone && oldPhone !== data.phone) deleteDoc(doc(db, "phones", oldPhone)).catch(() => {});

            // Sinal (só a hora) para o aviso de cadastro novo sair logo. Se falhar, o cadastro vale igual.
            const signal = writeBatch(db);
            signal.set(doc(db, "signals", "registro"), { em: serverTimestamp() });
            signal.commit().catch(() => {});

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

    // Número que já pertence a outro cadastro: o banco nega a leitura (e nunca diz de quem é).
    async function phoneTaken(phone, uid) {
      try {
        const snap = await getDoc(doc(db, "phones", phone));
        return snap.exists() && snap.data().uid !== uid;
      } catch (error) {
        if (error?.code === "permission-denied") return true;
        throw new Error("Não foi possível conferir o número agora. Verifique a internet e tente novamente.");
      }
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
    // Restaura os dados para quem for voltar não precisar digitar tudo de novo.
    const put = (id, value) => { const el = document.getElementById(id); if (el && value && !el.value) el.value = value; };
    put("pushNome", contact.name);
    put("pushTelefone", contact.phone);
    if (typeSelect && [...typeSelect.options].some((o) => o.value === contact.activity)) typeSelect.value = contact.activity;
    updateProfileFields();
    put("pushEmpresa", contact.companyName);
    if (stateSelect && contact.state) { stateSelect.value = contact.state; loadCities(contact.city); }
    Object.entries(preferenceInputs).forEach(([key, el]) => { if (el && typeof contact[key] === "boolean") el.checked = contact[key]; });
    updatePreferenceLabel();
    const granted = "Notification" in window && Notification.permission === "granted";
    if (active && granted) {
      setCadastro("ativo", contact);
      isSupported().then(async (ok) => {
        if (ok) listenForeground(getMessaging(app), await navigator.serviceWorker.ready);
      }).catch(() => {});
    } else if (contact.status === "descadastrado") {
      setCadastro("parado", contact);
    } else {
      setCadastro("nenhum");
      enableButton.textContent = "🔔 Reativar alertas neste celular";
      setStatus("Este celular já tem cadastro, mas as notificações estão desligadas. Marque a autorização e toque no botão para reativar.");
    }
  } catch (error) { console.error("Falha ao restaurar o cadastro:", error); }
});


// Cadastro do participante.
    form?.addEventListener("submit", async (event) => {
      event.preventDefault();

      if (cadastroState === "ativo") {
        setCadastro("ativo", { name: document.getElementById("pushNome").value });
        return;
      }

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

        const category = typeSelect?.value || "";
        const audience = category === "Imprensa" ? "Imprensa" : "Pessoa";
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
          companyType: orgType(),
          activity: category,
          state: stateSelect?.value || "",
          city: citySelect?.value || "",
          notifyAccidents,
          notifyRadarUpdates,
          notifyMovement,
          futureCommunicationsConsent: false
        };

        if (data.name.replace(/[^A-Za-zÀ-ÿ]/g, "").length < 3) {
          throw new Error("Informe seu nome.");
        }
        if (!category) throw new Error("Escolha uma opção em \"Você é\".");
        if (!data.city) throw new Error("Escolha seu estado e sua cidade.");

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

        if (await phoneTaken(data.phone, user.uid)) {
          throw new Error("Este número de celular já tem cadastro no Radar BR-365. Se você trocou de aparelho ou reinstalou o aplicativo, fale com a gente no Instagram @movimentobr365 para liberar o número.");
        }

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
        setTimeout(() => showExtract(registration).catch((error) => console.warn("Extrato não exibido:", error)), 3500);

        enableButton.textContent = "🔔 Quero receber alertas";
        enableButton.disabled = false;
        setCadastro("ativo", data);
        const avisos = [
          data.notifyAccidents && "acidentes",
          data.notifyRadarUpdates && "atualizações do Radar",
          data.notifyMovement && "novidades de O Movimento"
        ].filter(Boolean).join(", ");
        setStatus("Cadastro concluído! Este celular receberá: " + avisos + ".");
        if (cardTitle) {
          cardTitle.textContent = "✅ Cadastro concluído!";
          cardText.textContent = "Este celular receberá: " + avisos + ". Se um dia quiser, você pode parar de receber os alertas aqui.";
        }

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
        "Parar de receber os alertas neste celular? Seus dados continuam guardados no cadastro interno do Radar."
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
        setCadastro("parado", { name: document.getElementById("pushNome")?.value });
        if (cardStatus) cardStatus.textContent = "Pronto: este celular não receberá mais alertas.";
      } catch (error) {
        console.error("Falha ao descadastrar alertas:", error);
        if (cardStatus) cardStatus.textContent = "Não foi possível parar os alertas agora. Tente novamente.";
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
        const mine = await getDoc(doc(db, "contacts", user.uid));
        if (mine.exists() && mine.data().phone) await deleteDoc(doc(db, "phones", mine.data().phone)).catch(() => {});
        batch.delete(doc(db, "contacts", user.uid));
        await batch.commit();
        enableButton.disabled = false;
        enableButton.textContent = "🔔 Cadastrar e ativar alertas neste celular";
        setCadastro("nenhum");
        form?.reset();
        updateProfileFields();
        setStatus("Seus dados pessoais foram excluídos da base e os alertas deste dispositivo foram cancelados.");
      } catch (error) {
        console.error("Falha ao excluir cadastro:", error);
        if (cardStatus) cardStatus.textContent = "Não foi possível excluir os dados agora. Tente novamente.";
      } finally {
        deleteContactButton.disabled = false;
      }
    });

    window.__radarPushModuleReady = true;

    // Não apaga a mensagem de quem já está cadastrado.
    if (!enableButton?.disabled && !/cadastr/i.test(status?.textContent || "")) setStatus(
      "O celular vai pedir permissão para mostrar os avisos: toque em Permitir."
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
