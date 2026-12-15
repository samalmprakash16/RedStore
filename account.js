(() => {
    "use strict";

    const formSlider = document.getElementById("FormSlider");
    const authCard = document.querySelector(".auth-card");
    const accountPage = document.querySelector(".account-page");
    const loginPanel = document.getElementById("LoginPanel");
    const registerPanel = document.getElementById("RegisterPanel");

    function setMessage(id, message) {
        const element = document.getElementById(id);
        if (element) element.textContent = message;
    }

    function showRegister() {
        formSlider.classList.add("show-register");
        authCard.classList.add("register-active");
        accountPage.classList.add("register-mode");
        registerPanel.setAttribute("aria-hidden", "false");
        registerPanel.removeAttribute("inert");
        loginPanel.setAttribute("aria-hidden", "true");
        loginPanel.setAttribute("inert", "");
        document.getElementById("RegisterTab").setAttribute("aria-selected", "true");
        document.getElementById("LoginTab").setAttribute("aria-selected", "false");
        setMessage("LoginMessage", "");
    }

    function showLogin() {
        formSlider.classList.remove("show-register");
        authCard.classList.remove("register-active");
        accountPage.classList.remove("register-mode");
        registerPanel.setAttribute("aria-hidden", "true");
        registerPanel.setAttribute("inert", "");
        loginPanel.setAttribute("aria-hidden", "false");
        loginPanel.removeAttribute("inert");
        document.getElementById("LoginTab").setAttribute("aria-selected", "true");
        document.getElementById("RegisterTab").setAttribute("aria-selected", "false");
        setMessage("RegisterMessage", "");
    }

    function setBusy(form, busy) {
        const button = form.querySelector('button[type="submit"]');
        if (!button) return;
        button.disabled = busy;
        button.dataset.originalText ||= button.textContent;
        button.textContent = busy ? "Please wait…" : button.dataset.originalText;
    }

    async function request(url, body) {
        const response = await fetch(url, {
            method: "POST",
            credentials: "same-origin",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify(body)
        });
        const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "The request could not be completed.");
        return data;
    }

    function notifySignedIn() {
        if (window.parent !== window) {
            window.parent.postMessage({type: "redstore-account-authenticated"}, window.location.origin);
        } else {
            window.location.href = "index.html";
        }
    }

    function showSession(user) {
        const session = document.getElementById("SessionPanel");
        document.getElementById("AuthTabs").hidden = true;
        document.getElementById("AuthPanels").hidden = true;
        session.hidden = false;
        document.getElementById("SessionName").textContent = user.fullName;
        document.getElementById("SessionEmail").textContent = user.email;
        document.getElementById("SessionRole").textContent = user.role;
    }

    async function loadSession() {
        try {
            const response = await fetch("/api/auth/me", {credentials: "same-origin"});
            if (!response.ok) throw new Error("Could not check the current sign-in.");
            const {user} = await response.json();
            if (user) showSession(user);
        } catch (error) {
            console.error("Could not load the current account.", error);
        }
    }

    document.getElementById("AuthTabs").addEventListener("click", event => {
        const tab = event.target.closest("[data-auth-tab]");
        if (!tab) return;
        if (tab.dataset.authTab === "register") showRegister();
        else showLogin();
    });

    document.addEventListener("click", event => {
        const passwordToggle = event.target.closest("[data-toggle-password]");
        if (passwordToggle) {
            const input = document.getElementById(passwordToggle.dataset.togglePassword);
            const visible = input.type === "text";
            input.type = visible ? "password" : "text";
            passwordToggle.setAttribute("aria-pressed", String(!visible));
            passwordToggle.setAttribute("aria-label", visible ? "Show password" : "Hide password");
        }
        if (event.target.closest("[data-forgot-password]")) {
            setMessage("LoginMessage", "Password reset is not set up yet. Contact the store administrator.");
        }
        if (event.target.closest("#LogoutButton")) {
            void request("/api/auth/logout", {}).then(() => window.location.reload())
                .catch(error => setMessage("SessionMessage", error.message));
        }
    });

    document.getElementById("RegisterForm").addEventListener("submit", async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const password = String(data.get("password") || "");
        if (password !== String(data.get("confirmPassword") || "")) {
            setMessage("RegisterMessage", "Those passwords do not match.");
            return;
        }
        setBusy(form, true);
        try {
            const result = await request("/api/auth/register", {
                fullName: String(data.get("name") || "").trim(),
                email: String(data.get("email") || "").trim(),
                password,
                remember: Boolean(document.getElementById("RememberMe").checked)
            });
            showSession(result.user);
            setMessage("SessionMessage", "Your RedStore account is ready.");
            notifySignedIn();
        } catch (error) {
            setMessage("RegisterMessage", error.message);
        } finally {
            setBusy(form, false);
        }
    });

    document.getElementById("LoginForm").addEventListener("submit", async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        setBusy(form, true);
        try {
            const result = await request("/api/auth/login", {
                email: String(data.get("email") || "").trim(),
                password: String(data.get("password") || ""),
                remember: Boolean(document.getElementById("RememberMe").checked)
            });
            showSession(result.user);
            setMessage("SessionMessage", "Signed in successfully.");
            notifySignedIn();
        } catch (error) {
            setMessage("LoginMessage", error.message);
        } finally {
            setBusy(form, false);
        }
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "register") showRegister();
    void loadSession();
})();
