(() => {
    "use strict";

    const PAGE_SIZE = 8;
    const CART_SESSION_KEY = "redstore_cart_session_v1";
    const defaultImage = "/images/shirt1.jpg";
    const storeCategories = {
        sports: {
            label: "Sports & Watches", tagline: "SPORTS & WATCHES", icon: "⚽",
            badge: "NEW SEASON PRO GEAR 2026", titleFirst: "Give Your Workout", titleSecond: "A New Style!",
            description: "Success isn't always about greatness—it's about consistency. Consistent hard work gains success. Greatness will come.",
            action: "Explore Now", secondary: "View Collections",
            proof: ["15k+|Active Athletes", "4.9 ★|Verified Reviews", "48hr|Express Delivery"],
            cardOne: "Pro Performance", cardOneDetail: "Breathable Dri-Fit Tech", discount: "-30%", cardTwo: "Matchday Kit Drop",
            quick: ["watch for men under 1000", "watch for women", "female watch", "premium watch under 100000", "budget watch"]
        },
        grocery: {
            label: "Grocery & Fresh", tagline: "GROCERY & FRESH", icon: "🥑",
            badge: "FRESH PICKS · DAILY ESSENTIALS", titleFirst: "Fresh Picks for", titleSecond: "Everyday Living",
            description: "Bring home fresh favorites and pantry essentials for easy, feel-good meals. Discover everyday value with convenient delivery.",
            action: "Shop Fresh", secondary: "Explore Groceries",
            proof: ["Fresh|Daily Picks", "4.8 ★|Happy Homes", "Easy|Local Delivery"],
            cardOne: "Freshness First", cardOneDetail: "Everyday pantry essentials", discount: "FRESH", cardTwo: "Good Things, Daily",
            quick: ["fresh fruit under 1000", "grocery essentials", "snacks under 500", "fresh picks"]
        },
        tech: {
            label: "Computers & Tech", tagline: "COMPUTERS & TECH", icon: "💻",
            badge: "SMART TECH · READY FOR WHAT'S NEXT", titleFirst: "Power Up Your", titleSecond: "Everyday Tech",
            description: "Find the devices and accessories that help you work, create, and stay connected. Explore dependable tech for every day.",
            action: "Explore Tech", secondary: "Browse Devices",
            proof: ["Smart|Device Picks", "4.8 ★|Top Rated", "Easy|Secure Shopping"],
            cardOne: "Built for Focus", cardOneDetail: "Everyday computing essentials", discount: "TECH", cardTwo: "Upgrade Your Setup",
            quick: ["laptop under 50000", "smartphone", "computer accessories", "wireless tech"]
        },
        books: {
            label: "Books & Study", tagline: "BOOKS & STUDY", icon: "📚",
            badge: "IDEAS THAT TAKE YOU FURTHER", titleFirst: "Turn Every Page", titleSecond: "Into Progress",
            description: "Make room for new ideas with study essentials, useful reads, and tools for your next big goal. Your next chapter starts here.",
            action: "Find Your Read", secondary: "Study Essentials",
            proof: ["New|Ideas Daily", "4.9 ★|Reader Picks", "Ready|For Study Time"],
            cardOne: "Make Time to Learn", cardOneDetail: "Study picks for every goal", discount: "READ", cardTwo: "Your Next Chapter",
            quick: ["study books", "books under 1000", "notebooks and study", "reading picks"]
        },
        home: {
            label: "Home & Living", tagline: "HOME & LIVING", icon: "🏡",
            badge: "LITTLE DETAILS · BIGGER COMFORT", titleFirst: "Make Every Space", titleSecond: "Feel Like Home",
            description: "Discover useful home essentials and thoughtful details that make everyday routines feel a little easier and more comfortable.",
            action: "Shop Home", secondary: "Explore Living",
            proof: ["Easy|Everyday Finds", "4.8 ★|Home Favorites", "Made|For Your Space"],
            cardOne: "Comfort Starts Here", cardOneDetail: "Useful home essentials", discount: "HOME", cardTwo: "Refresh Your Space",
            quick: ["home essentials", "kitchen under 2000", "home decor", "appliances"]
        },
        all: {
            label: "All Categories", tagline: "ONE STORE · EVERY CATEGORY", icon: "🛍️",
            badge: "DISCOVER MORE · ALL IN ONE PLACE", titleFirst: "Everything You Love", titleSecond: "In One Store",
            description: "Explore sports, fresh groceries, computers, books, and home essentials in one easy-to-shop RedStore collection.",
            action: "Explore Store", secondary: "See Categories",
            proof: ["6|Store Categories", "4.8 ★|Customer Picks", "Easy|One-Stop Shop"],
            cardOne: "One Store, More Choice", cardOneDetail: "Picks across every category", discount: "PICKS", cardTwo: "Made for Every Day",
            quick: ["watch for men under 1000", "fresh groceries", "laptop under 50000", "books under 1000", "home essentials"]
        }
    };
    const themes = {
        sports: ["#ff5a2b", "#e0481f", "#fff8f6", "#ffe2dc", "#fff2ee"],
        grocery: ["#16a34a", "#15803d", "#f0fdf4", "#dcfce7", "#f0fdf4"],
        tech: ["#2563eb", "#1d4ed8", "#eff6ff", "#dbeafe", "#eff6ff"],
        books: ["#d97706", "#b45309", "#fffbeb", "#fef3c7", "#fffbeb"],
        home: ["#0d9488", "#0f766e", "#f0fdfa", "#ccfbf1", "#f0fdfa"],
        all: ["#ff5a2b", "#e0481f", "#fff8f6", "#ffe2dc", "#fff2ee"]
    };
    let activeQuery = "";
    let activeCategory = "all";
    let activeStoreCategory = "sports";
    let products = [];
    let cart = readCart();
    let currentUser = null;
    let page = 1;
    let totalResults = 0;
    let hasMore = false;
    let loadingPage = false;
    let requestId = 0;
    let activeCatalogController = null;
    let observer = null;
    let toastTimer;

    const byId = id => document.getElementById(id);
    const productGrid = byId("ProductGrid");
    const featuredGrid = byId("featuredGrid");
    const toast = byId("StoreToast");

    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, character => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        })[character]);
    }

    function money(value) {
        return "₹" + Number(value || 0).toLocaleString("en-IN", {maximumFractionDigits: 0});
    }

    function discountFor(product) {
        return Number(product.mrp) > 0
            ? Math.max(0, Math.round((1 - Number(product.price) / Number(product.mrp)) * 100))
            : 0;
    }

    function imageUrl(product) {
        const url = String(product.media?.frontUrl || "");
        return /^(\/media\/[\w.-]+|\/images\/[\w .()-]+|https:\/\/[^\s"'<>]+)$/i.test(url)
            ? url : defaultImage;
    }

    function readCart() {
        try {
            const value = JSON.parse(sessionStorage.getItem(CART_SESSION_KEY) || "[]");
            return Array.isArray(value) ? value.filter(item =>
                item && typeof item.productId === "string" && Number.isInteger(item.quantity) && item.quantity > 0
            ) : [];
        } catch (error) {
            console.error("Could not read the current-tab cart.", error);
            return [];
        }
    }

    function saveCart() {
        try {
            sessionStorage.setItem(CART_SESSION_KEY, JSON.stringify(cart));
        } catch (error) {
            console.error("Could not save the cart in this tab.", error);
            showToast("The cart could not be saved in this tab.", true);
        }
        updateCartBadges();
        void renderCart();
    }

    function showToast(message, isError = false) {
        if (!toast) {
            console[isError ? "error" : "info"](message);
            return;
        }
        toast.textContent = message;
        toast.classList.toggle("is-error", isError);
        toast.classList.add("is-visible");
        window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 3500);
    }

    async function apiRequest(url, options = {}) {
        const response = await fetch(url, {
            credentials: "same-origin",
            ...options
        });
        if (response.status === 204) return null;
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
        return data;
    }

    function updateCartBadges() {
        const count = cart.reduce((sum, item) => sum + item.quantity, 0);
        document.querySelectorAll(".cart-count").forEach(item => item.textContent = String(count));
        document.querySelectorAll(".cart-action").forEach(item =>
            item.setAttribute("aria-label", `Shopping cart, ${count} ${count === 1 ? "item" : "items"}`)
        );
    }

    function updateCategoryTheme() {
        const category = storeCategories[activeStoreCategory] || storeCategories.sports;
        const theme = themes[activeStoreCategory] || themes.sports;
        const root = document.body;
        ["--brand-orange", "--brand-orange-hover", "--soft-peach", "--tint-bg", "--hero-mid"]
            .forEach((property, index) => root.style.setProperty(property, theme[index]));
        root.style.setProperty("--primary", theme[0]);
        root.style.setProperty("--primary-hover", theme[1]);
        root.style.setProperty("--soft-bg", theme[2]);
        root.style.setProperty("--hero-start", theme[3]);
        root.style.setProperty("--ring-color", theme[0]);
        root.dataset.category = activeStoreCategory;

        document.querySelectorAll("[data-store-category]").forEach(button => {
            const selected = button.dataset.storeCategory === activeStoreCategory;
            button.classList.toggle("is-active", selected);
            button.setAttribute("aria-pressed", String(selected));
        });
        const tagline = byId("CategoryTagline");
        if (tagline) tagline.textContent = category.tagline;
        const textById = {
            HeroBadgeText: category.badge, HeroCardOne: category.cardOne,
            HeroCardOneDetail: category.cardOneDetail, HeroDiscount: category.discount, HeroCardTwo: category.cardTwo
        };
        Object.entries(textById).forEach(([id, text]) => {
            const element = byId(id);
            if (element) element.textContent = text;
        });
        const cardTwoDetail = byId("HeroCardTwoDetail");
        if (cardTwoDetail) cardTwoDetail.textContent = activeStoreCategory === "sports"
            ? "Limited stock available" : `Explore ${category.label}`;
        const firstTitle = document.querySelector(".hero-headline-first");
        const secondTitle = document.querySelector(".hero-headline-highlight");
        const heroDescription = document.querySelector(".hero-description");
        if (firstTitle) firstTitle.textContent = category.titleFirst;
        if (secondTitle) secondTitle.textContent = category.titleSecond;
        if (heroDescription) heroDescription.textContent = category.description;
        const icon = document.querySelector(".performance-card .floating-icon");
        if (icon) icon.textContent = category.icon;
        const heroImage = byId("HeroArtwork");
        const artwork = {
            sports: "/images/Foot.png", grocery: "/images/grocery-basket.svg", tech: "/images/tech-setup.svg",
            books: "/images/books-study.svg", home: "/images/home-living.svg", all: "/images/Foot.png"
        }[activeStoreCategory];
        if (heroImage && artwork) {
            heroImage.src = artwork;
            heroImage.alt = `${category.label} collection`;
        }
        const primaryAction = byId("HeroPrimaryAction");
        const secondaryAction = byId("HeroSecondaryAction");
        if (primaryAction) primaryAction.innerHTML = `${escapeHtml(category.action)} <span aria-hidden="true">→</span>`;
        if (secondaryAction) secondaryAction.textContent = category.secondary;
        category.proof.forEach((value, index) => {
            const item = document.querySelector(`[data-hero-proof="${index}"]`);
            if (!item) return;
            const [strong, label] = value.split("|");
            item.querySelector("strong").textContent = strong;
            item.querySelector("span:last-child").textContent = label;
        });
        document.querySelectorAll("[data-category-chips]").forEach(container => {
            container.innerHTML = category.quick.map(query =>
                `<button class="quick-search-chip" type="button" data-search-chip="${escapeHtml(query)}">${escapeHtml(query)}</button>`
            ).join("");
        });
        document.querySelectorAll(".home-category-combo,.store-category-combo").forEach(combo =>
            combo.setAttribute("aria-label", `Shop categories, ${category.label} selected`)
        );
        const eyebrow = byId("CatalogEyebrow");
        const title = byId("CatalogTitle");
        const lead = byId("CatalogLead");
        if (eyebrow) eyebrow.textContent = `REDSTORE INDIA · ${category.tagline}`;
        if (title) title.textContent = activeStoreCategory === "all" ? "Shop every RedStore category" : `Explore ${category.label}`;
        if (lead) lead.textContent = `${category.description} All prices are shown in Indian rupees.`;
    }

    function updateCatalogUrl() {
        if (!productGrid) return;
        const params = new URLSearchParams(window.location.search);
        params.set("storeCategory", activeStoreCategory);
        if (activeQuery) params.set("q", activeQuery);
        else params.delete("q");
        if (activeCategory !== "all") params.set("category", activeCategory);
        else params.delete("category");
        window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}${window.location.hash}`);
    }

    function priceBlock(product, detailed = false) {
        return `<div class="store-price-line ${detailed ? "detail-price" : ""}">
            <strong class="store-price-current">${money(product.price)}</strong>
            <del class="store-price-mrp">M.R.P. ${money(product.mrp)}</del>
            <span class="store-discount">${discountFor(product)}% OFF</span>
        </div><small class="store-tax-note">Inclusive of all taxes</small>`;
    }

    function ratingMarkup(product) {
        if (!Number(product.rating)) return `<span class="store-rating" aria-label="Not rated yet">Not rated yet</span>`;
        return `<span class="store-rating" aria-label="${Number(product.rating).toFixed(1)} out of 5 stars">★★★★★ <small>(${Number(product.reviews).toLocaleString("en-IN")})</small></span>`;
    }

    function productCard(product, featured = false) {
        const image = escapeHtml(imageUrl(product));
        const name = escapeHtml(product.name);
        const id = escapeHtml(product._id);
        const category = escapeHtml(product.category);
        const gender = escapeHtml(product.gender);
        const description = escapeHtml(product.description);
        if (featured) {
            return `<article class="featured-card store-featured-card">
                <button type="button" class="product-image-wrap" data-product-open="${id}" aria-label="View ${name}">
                    <span class="product-tag">${discountFor(product) > 25 ? "BEST VALUE" : category.toUpperCase()}</span>
                    <img src="${image}" alt="${name}" loading="lazy">
                </button>
                <div class="product-card-info">
                    <div><span class="product-category">${category.toUpperCase()}</span><h3>${name}</h3></div>
                    <div class="product-price-block">${priceBlock(product)}</div>
                </div>
                <p class="product-preview">${description}</p>
                <small class="product-stock-note">${product.inStock ? `${Number(product.stockCount).toLocaleString("en-IN")} in stock` : "Out of stock"}</small>
                <div class="product-card-bottom store-product-bottom">
                    ${ratingMarkup(product)}
                    <button type="button" class="quick-add" data-add-cart="${id}" ${product.inStock ? "" : "disabled"}>+ Add</button>
                </div>
            </article>`;
        }
        return `<article class="store-product-card">
            <button type="button" class="store-product-open" data-product-open="${id}" aria-label="View ${name}">
                <span class="store-product-image"><span class="store-product-badge">${discountFor(product)}% OFF</span><img src="${image}" alt="${name}" loading="lazy"></span>
                <span class="store-product-category">${category} · ${gender}</span>
                <span class="store-product-name">${name}</span>
            </button>
            <p class="store-product-preview">${description}</p>
            ${priceBlock(product)}
            <small class="product-stock-note">${product.inStock ? `${Number(product.stockCount).toLocaleString("en-IN")} in stock` : "Out of stock"}</small>
            <div class="store-product-bottom">${ratingMarkup(product)}
                <button type="button" class="store-add-button" data-add-cart="${id}" ${product.inStock ? "" : "disabled"}>+ Add</button>
            </div>
        </article>`;
    }

    function catalogParams(requestedPage, pageSize) {
        const params = new URLSearchParams({
            q: activeQuery, storeCategory: activeStoreCategory,
            category: activeCategory, page: String(requestedPage), pageSize: String(pageSize)
        });
        const sort = byId("SortProducts");
        if (sort) params.set("sort", sort.value);
        return params;
    }

    function updateCatalogStatus() {
        const status = byId("CatalogStatus");
        if (!status) return;
        const shown = products.length;
        status.textContent = shown < totalResults
            ? `Showing ${shown} of ${totalResults} matching results.`
            : `Showing all ${totalResults} matching result${totalResults === 1 ? "" : "s"}.`;
    }

    async function loadCatalog(reset = true) {
        if (!productGrid || (!reset && loadingPage)) return;
        const currentRequest = reset ? ++requestId : requestId;
        if (reset) {
            if (activeCatalogController) activeCatalogController.abort();
            loadingPage = false;
            page = 1;
            totalResults = 0;
            hasMore = false;
            products = [];
            productGrid.innerHTML = "";
            if (byId("CatalogStatus")) byId("CatalogStatus").textContent = "Searching the RedStore catalog…";
        }
        loadingPage = true;
        const controller = new AbortController();
        if (reset) activeCatalogController = controller;
        try {
            const response = await apiRequest(`/api/products/search?${catalogParams(page, PAGE_SIZE)}`, {signal: controller.signal});
            if (currentRequest !== requestId) return;
            products = reset ? response.items : products.concat(response.items);
            totalResults = response.totalResults;
            hasMore = response.hasMore;
            if (response.storeCategory && response.storeCategory !== activeStoreCategory) {
                activeStoreCategory = response.storeCategory;
                updateCategoryTheme();
                updateCatalogUrl();
            }
            if (!products.length) {
                productGrid.innerHTML = `<div class="store-empty-state"><h3>No matching products</h3><p>Try a different search or category. The local catalog is managed by RedStore developers.</p></div>`;
            } else {
                productGrid.insertAdjacentHTML("beforeend", response.items.map(item => productCard(item)).join(""));
            }
            page = response.page + 1;
            updateCatalogStatus();
            const more = byId("LoadMoreProducts");
            if (more) more.hidden = !hasMore;
            setupObserver();
        } catch (error) {
            if (error.name === "AbortError") return;
            console.error("Could not load catalog results.", error);
            if (currentRequest === requestId) {
                if (byId("CatalogStatus")) byId("CatalogStatus").textContent = "The catalog could not be loaded.";
                if (reset) productGrid.innerHTML = `<div class="store-empty-state"><h3>Catalog unavailable</h3><p>${escapeHtml(error.message)} Check the MongoDB connection and try again.</p></div>`;
                showToast(error.message, true);
            }
        } finally {
            if (currentRequest === requestId) {
                loadingPage = false;
                if (activeCatalogController === controller) activeCatalogController = null;
            }
        }
    }

    function setupObserver() {
        if (observer) observer.disconnect();
        const sentinel = byId("ProductSentinel");
        if (!sentinel || !("IntersectionObserver" in window)) return;
        observer = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting) && hasMore && !loadingPage) void loadCatalog(false);
        }, {rootMargin: "160px"});
        observer.observe(sentinel);
    }

    async function loadFeatured() {
        if (!featuredGrid) return;
        try {
            const params = new URLSearchParams({
                storeCategory: activeStoreCategory, page: "1", pageSize: "4"
            });
            const result = await apiRequest(`/api/products/search?${params}`);
            featuredGrid.innerHTML = result.items.map(item => productCard(item, true)).join("");
        } catch (error) {
            console.error("Could not load featured products.", error);
            featuredGrid.innerHTML = `<div class="store-empty-state"><p>${escapeHtml(error.message)}</p></div>`;
        }
    }

    function renderMedia(product) {
        const entries = [
            ["frontUrl", "Front"], ["sideUrl", "Side"], ["backUrl", "Back"]
        ].filter(([key]) => product.media?.[key]);
        const selected = entries[0] || ["", ""];
        const gallery = entries.map(([key, label]) =>
            `<button type="button" class="media-thumb" data-product-media="${escapeHtml(product.media[key])}" aria-label="Show ${label} view"><img src="${escapeHtml(product.media[key])}" alt="${label} view"></button>`
        ).join("");
        const video = product.media?.videoUrl
            ? `<button type="button" class="media-thumb" data-product-video="${escapeHtml(product.media.videoUrl)}">Play video</button>`
            : "";
        return `<div class="product-media-gallery">
            <div class="product-detail-image" id="ProductMediaStage"><img src="${escapeHtml(selected[0] ? product.media[selected[0]] : defaultImage)}" alt="${escapeHtml(product.name)}"></div>
            <div class="media-thumbnails">${gallery}${video}</div>
        </div>`;
    }

    async function openProduct(id) {
        const dialog = byId("ProductDialog");
        if (!dialog) return;
        try {
            const {product} = await apiRequest(`/api/products/${encodeURIComponent(id)}`);
            renderProductDetail(product);
            if (!dialog.open) dialog.showModal();
        } catch (error) {
            showToast(error.message, true);
        }
    }

    function renderProductDetail(product) {
        const content = byId("ProductDialogContent");
        if (!content) return;
        const stockDetails = product.inStock
            ? `<div class="detail-stock"><strong>${Number(product.stockCount).toLocaleString("en-IN")} in stock</strong><span>Usually dispatched within 1–2 days</span><span>Free delivery on orders above ₹999</span></div>`
            : `<div class="detail-stock"><strong>Out of stock</strong><span>Please check back later.</span></div>`;
        const editor = currentUser && ["developer", "admin"].includes(currentUser.role)
            ? `<form class="live-price-form" data-live-price-form="${escapeHtml(product._id)}">
                <label>Live price (₹)<input type="number" name="price" min="1" step="1" value="${Number(product.price)}" required></label>
                <label>M.R.P. (₹)<input type="number" name="mrp" min="1" step="1" value="${Number(product.mrp)}" required></label>
                <label>Stock quantity<input type="number" name="stockCount" min="0" step="1" value="${Number(product.stockCount)}" required></label>
                <button class="store-button" type="submit">Save inventory</button>
            </form>` : "";
        content.innerHTML = `<div class="product-detail-layout">
            ${renderMedia(product)}
            <div class="product-detail-copy">
                <span class="store-product-category">${escapeHtml(product.category)} · ${escapeHtml(product.gender)}</span>
                <h2>${escapeHtml(product.name)}</h2>
                <p class="detail-rating">${Number(product.rating) ? `★★★★★ <small>${Number(product.rating).toFixed(1)} · ${Number(product.reviews).toLocaleString("en-IN")} ratings</small>` : "<small>Not rated yet</small>"}</p>
                ${priceBlock(product, true)}
                <p class="detail-description"><strong>About this item</strong><br>${escapeHtml(product.description)}</p>
                ${stockDetails}
                <div class="detail-actions">
                    <button class="store-button" type="button" data-add-cart="${escapeHtml(product._id)}" ${product.inStock ? "" : "disabled"}>Add to Cart</button>
                    <button class="store-button store-button-secondary" type="button" data-close-dialog>Continue shopping</button>
                </div>
                ${editor}
            </div>
        </div>`;
    }

    function closeDialog(dialog) {
        if (dialog?.open) dialog.close();
    }

    async function addToCart(id) {
        let product = products.find(item => item._id === id);
        try {
            if (!product) product = (await apiRequest(`/api/products/${encodeURIComponent(id)}`)).product;
            const existing = cart.find(item => item.productId === id);
            const quantity = existing ? existing.quantity : 0;
            if (!product.inStock || quantity >= product.stockCount) {
                showToast("The requested quantity is not available in stock.", true);
                return;
            }
            if (existing) existing.quantity += 1;
            else cart.push({productId: id, quantity: 1});
            saveCart();
            showToast("Added to your cart.");
        } catch (error) {
            showToast(error.message, true);
        }
    }

    async function renderCart() {
        const container = byId("CartItems");
        if (!container) return;
        if (!cart.length) {
            container.innerHTML = `<div class="cart-empty"><div class="cart-empty-icon" aria-hidden="true">🛍</div><h2>Your cart is waiting for something great</h2><p>Your cart stays in this tab for this demo.</p><a class="store-button" href="product.html">Browse products</a></div>`;
            updateCartTotals([]);
            return;
        }
        try {
            const productsInCart = await Promise.all(cart.map(async item => {
                try {
                    return {item, product: (await apiRequest(`/api/products/${encodeURIComponent(item.productId)}`)).product};
                } catch (error) {
                    return {item, product: null};
                }
            }));
            container.innerHTML = productsInCart.map(({item, product}) => {
                if (!product) return `<article class="cart-item cart-item-unavailable"><div class="cart-item-copy"><h3>Product unavailable</h3><button class="cart-remove" type="button" data-remove-cart="${escapeHtml(item.productId)}">Remove</button></div></article>`;
                return `<article class="cart-item">
                    <div class="cart-item-image"><img src="${escapeHtml(imageUrl(product))}" alt="${escapeHtml(product.name)}"></div>
                    <div class="cart-item-copy"><h3>${escapeHtml(product.name)}</h3>
                        <p>${escapeHtml(product.category)} · ${money(product.price)} each · ${product.inStock ? `${Number(product.stockCount).toLocaleString("en-IN")} in stock` : "Out of stock"}</p>
                        <button class="cart-remove" type="button" data-remove-cart="${escapeHtml(item.productId)}">Remove</button>
                        <div class="cart-quantity"><label for="quantity-${escapeHtml(item.productId)}">Quantity</label>
                            <input id="quantity-${escapeHtml(item.productId)}" type="number" min="1" max="${Math.min(99, product.stockCount)}" value="${item.quantity}" data-cart-quantity="${escapeHtml(item.productId)}" ${product.inStock ? "" : "disabled"}>
                        </div>
                    </div>
                    <div class="cart-item-total"><strong>${money(product.price * item.quantity)}</strong><small>Inclusive of all taxes</small></div>
                </article>`;
            }).join("");
            updateCartTotals(productsInCart.filter(entry => entry.product).map(entry => ({...entry, product: entry.product})));
        } catch (error) {
            console.error("Could not display the cart.", error);
            showToast(error.message, true);
        }
    }

    function updateCartTotals(entries) {
        const subtotal = entries.reduce((sum, {item, product}) => sum + product.price * item.quantity, 0);
        const shipping = subtotal === 0 || subtotal >= 999 ? 0 : 99;
        if (byId("CartItemCount")) {
            const count = cart.reduce((sum, item) => sum + item.quantity, 0);
            byId("CartItemCount").textContent = `${count} ${count === 1 ? "item" : "items"}`;
        }
        if (byId("CartSubtotal")) byId("CartSubtotal").textContent = money(subtotal);
        if (byId("CartShipping")) byId("CartShipping").textContent = shipping ? money(shipping) : "FREE";
        if (byId("CartTotal")) byId("CartTotal").textContent = money(subtotal + shipping);
    }

    function selectStoreCategory(categoryId) {
        if (!Object.hasOwn(storeCategories, categoryId)) return;
        activeStoreCategory = categoryId;
        activeCategory = "all";
        if (byId("CatalogCategory")) byId("CatalogCategory").value = "all";
        updateCategoryTheme();
        updateCatalogUrl();
        if (productGrid) void loadCatalog(true);
        if (featuredGrid) void loadFeatured();
    }

    async function loadIdentity() {
        try {
            const {user} = await apiRequest("/api/auth/me");
            currentUser = user;
            updateRoleUi();
        } catch (error) {
            console.error("Could not check the current sign-in.", error);
        }
    }

    function updateRoleUi() {
        const hasDeveloperRole = currentUser && ["developer", "admin"].includes(currentUser.role);
        document.querySelectorAll("[data-developer-only]").forEach(element => {
            element.hidden = !hasDeveloperRole;
        });
        document.querySelectorAll("[data-open-intake]").forEach(element => {
            element.hidden = !hasDeveloperRole;
        });
        document.querySelectorAll(".site-nav").forEach(nav => {
            let link = nav.querySelector("[data-developer-link]");
            if (hasDeveloperRole && !link) {
                link = document.createElement("a");
                link.href = "product.html?intake=1";
                link.textContent = "Developer intake";
                link.dataset.developerLink = "";
                nav.appendChild(link);
            } else if (!hasDeveloperRole && link) link.remove();
        });
    }

    function setupHeader() {
        const menuToggle = byId("MenuToggle");
        const nav = byId("SiteNav");
        if (!menuToggle || !nav) return;
        menuToggle.addEventListener("click", () => {
            const open = nav.classList.toggle("is-open");
            menuToggle.setAttribute("aria-expanded", String(open));
            menuToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
        });
        nav.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
            nav.classList.remove("is-open");
            menuToggle.setAttribute("aria-expanded", "false");
        }));
    }

    function bindEvents() {
        setupHeader();
        document.addEventListener("click", event => {
            const target = event.target;
            const addButton = target.closest("[data-add-cart]");
            if (addButton) {
                event.preventDefault();
                void addToCart(addButton.dataset.addCart);
                return;
            }
            const productButton = target.closest("[data-product-open]");
            if (productButton) {
                event.preventDefault();
                void openProduct(productButton.dataset.productOpen);
                return;
            }
            const categoryButton = target.closest("[data-store-category]");
            if (categoryButton) {
                selectStoreCategory(categoryButton.dataset.storeCategory);
                return;
            }
            const chip = target.closest("[data-search-chip]");
            if (chip) {
                if (byId("CatalogCategory")) byId("CatalogCategory").value = "all";
                activeCategory = "all";
                setSearch(chip.dataset.searchChip);
                return;
            }
            const mediaButton = target.closest("[data-product-media]");
            if (mediaButton) {
                const stage = byId("ProductMediaStage");
                if (stage) stage.innerHTML = `<img src="${escapeHtml(mediaButton.dataset.productMedia)}" alt="Product view">`;
                return;
            }
            const videoButton = target.closest("[data-product-video]");
            if (videoButton) {
                const stage = byId("ProductMediaStage");
                if (stage) stage.innerHTML = `<video controls playsinline src="${escapeHtml(videoButton.dataset.productVideo)}"></video>`;
                return;
            }
            const removeButton = target.closest("[data-remove-cart]");
            if (removeButton) {
                cart = cart.filter(item => item.productId !== removeButton.dataset.removeCart);
                saveCart();
                return;
            }
            if (target.closest("#LoadMoreProducts")) {
                if (hasMore && !loadingPage) void loadCatalog(false);
                return;
            }
            if (target.closest("[data-open-account]")) {
                const dialog = byId("AccountDialog");
                if (dialog && !dialog.open) dialog.showModal();
                return;
            }
            if (target.closest("[data-open-intake]")) {
                if (!currentUser || !["developer", "admin"].includes(currentUser.role)) {
                    showToast("Developer access is required.", true);
                    return;
                }
                const dialog = byId("AddProductDialog");
                if (dialog && !dialog.open) dialog.showModal();
                return;
            }
            if (target.closest("[data-close-dialog]")) closeDialog(target.closest("dialog"));
            if (target.closest("[data-checkout]")) showToast("Checkout is not enabled yet.");
        });

        document.addEventListener("submit", event => {
            if (event.target.matches("[data-catalog-search]")) {
                event.preventDefault();
                const query = byId("CatalogQuery")?.value || "";
                activeQuery = query.trim();
                if (!productGrid) {
                    const url = new URL("product.html", window.location.href);
                    url.searchParams.set("q", activeQuery);
                    if (activeStoreCategory !== "all") url.searchParams.set("storeCategory", activeStoreCategory);
                    window.location.href = url.toString();
                    return;
                }
                setSearch(activeQuery);
            }
            if (event.target.matches("#VendorIntakeForm")) {
                event.preventDefault();
                void submitVendorForm(event.target);
            }
            if (event.target.matches("[data-live-price-form]")) {
                event.preventDefault();
                void updateProduct(event.target);
            }
        });

        const categorySelect = byId("CatalogCategory");
        if (categorySelect) categorySelect.addEventListener("change", () => {
            activeCategory = categorySelect.value;
            const mapping = {
                Watches: "sports", Shoes: "sports", Clothing: "sports", Jackets: "sports",
                Groceries: "grocery", Computers: "tech", Accessories: "tech", Audio: "tech",
                Smartphones: "tech", Books: "books", "Study Essentials": "books",
                "Home & Living": "home", Furniture: "home", Appliances: "home"
            };
            if (mapping[activeCategory]) activeStoreCategory = mapping[activeCategory];
            updateCategoryTheme();
            updateCatalogUrl();
            void loadCatalog(true);
        });
        const sortSelect = byId("SortProducts");
        if (sortSelect) sortSelect.addEventListener("change", () => void loadCatalog(true));
        const cartItems = byId("CartItems");
        if (cartItems) cartItems.addEventListener("change", async event => {
            const input = event.target.closest("[data-cart-quantity]");
            if (!input) return;
            const id = input.dataset.cartQuantity;
            const entry = cart.find(item => item.productId === id);
            if (!entry) return void renderCart();
            try {
                const {product} = await apiRequest(`/api/products/${encodeURIComponent(id)}`);
                if (!product.inStock) {
                    entry.quantity = 1;
                    showToast("This item is out of stock.", true);
                } else {
                    entry.quantity = Math.min(product.stockCount, 99, Math.max(1, Math.floor(Number(input.value) || 1)));
                }
                saveCart();
            } catch (error) {
                showToast(error.message, true);
                void renderCart();
            }
        });
        window.addEventListener("message", event => {
            if (event.origin !== window.location.origin || event.data?.type !== "redstore-account-authenticated") return;
            closeDialog(byId("AccountDialog"));
            void loadIdentity();
            showToast("Signed in successfully.");
        });
    }

    function setSearch(query) {
        activeQuery = String(query || "").trim();
        if (byId("CatalogQuery")) byId("CatalogQuery").value = activeQuery;
        updateCatalogUrl();
        if (productGrid) void loadCatalog(true);
    }

    async function submitVendorForm(form) {
        if (!currentUser || !["developer", "admin"].includes(currentUser.role)) {
            showToast("Developer access is required.", true);
            return;
        }
        const button = form.querySelector('button[type="submit"]');
        if (button) button.disabled = true;
        try {
            const result = await apiRequest("/api/products", {method: "POST", body: new FormData(form)});
            form.reset();
            closeDialog(byId("AddProductDialog"));
            showToast(`${result.product.name} was analyzed and saved to the catalog.`);
            activeQuery = "";
            if (byId("CatalogQuery")) byId("CatalogQuery").value = "";
            if (productGrid) void loadCatalog(true);
            if (featuredGrid) void loadFeatured();
        } catch (error) {
            showToast(error.message, true);
        } finally {
            if (button) button.disabled = false;
        }
    }

    async function updateProduct(form) {
        if (!currentUser || !["developer", "admin"].includes(currentUser.role)) {
            showToast("Developer access is required.", true);
            return;
        }
        const formData = new FormData(form);
        const body = Object.fromEntries(formData.entries());
        for (const key of Object.keys(body)) body[key] = Number(body[key]);
        try {
            const {product} = await apiRequest(`/api/products/${encodeURIComponent(form.dataset.livePriceForm)}`, {
                method: "PATCH",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify(body)
            });
            renderProductDetail(product);
            if (productGrid) void loadCatalog(true);
            if (featuredGrid) void loadFeatured();
            showToast("Price and stock were updated.");
        } catch (error) {
            showToast(error.message, true);
        }
    }

    async function initialize() {
        const params = new URLSearchParams(window.location.search);
        if (Object.hasOwn(storeCategories, params.get("storeCategory"))) {
            activeStoreCategory = params.get("storeCategory");
        }
        activeQuery = params.get("q") || "";
        activeCategory = params.get("category") || "all";
        if (byId("CatalogQuery")) byId("CatalogQuery").value = activeQuery;
        if (byId("CatalogCategory") && [...byId("CatalogCategory").options].some(option => option.value === activeCategory)) {
            byId("CatalogCategory").value = activeCategory;
        }
        updateCategoryTheme();
        bindEvents();
        updateCartBadges();
        await loadIdentity();
        if (productGrid) await loadCatalog(true);
        if (featuredGrid) await loadFeatured();
        if (byId("CartItems")) await renderCart();
        if (params.get("intake") === "1" && currentUser && ["developer", "admin"].includes(currentUser.role)) {
            byId("AddProductDialog")?.showModal();
        }
        const requestedProduct = params.get("product");
        if (requestedProduct) void openProduct(requestedProduct);
    }

    void initialize();
})();
