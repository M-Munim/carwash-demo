import axios from "axios";
import { BASE_URL, API_PATHS } from "./apiPaths";
import { demoAdapter } from "./demo";

// =======================================
// AXIOS CLIENT SETUP
// =======================================

export const api = axios.create({
    baseURL: BASE_URL,
    // Demo: every request is answered in the browser (utils/demo), no server.
    adapter: demoAdapter,
    timeout: 15000,
    headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
    },
});

// Attach token automatically
api.interceptors.request.use((config) => {
    if (typeof window !== 'undefined') {
        const token = localStorage.getItem("token");
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
    }
    return config;
});

// Global error handling with 401/403 support
api.interceptors.response.use(
    (response) => response,
    (error) => {
        // Don't handle cancelled requests
        if (axios.isCancel(error)) {
            return Promise.reject(error);
        }

        const status = error?.response?.status;
        const message =
            error?.response?.data?.message ||
            error?.response?.data?.error ||
            "Something went wrong";

        // Handle authentication errors
        if (status === 401) {
            if (typeof window !== 'undefined') {
                localStorage.removeItem('token');
                localStorage.removeItem('user');
                localStorage.removeItem('userRole');
                // Only redirect if not already on login page. Never from the customer
                // kiosk or the queue TV: those show their own message instead.
                const path = window.location.pathname;
                const publicScreen = path.startsWith('/kiosk') || path.startsWith('/queue');
                if (!path.includes('/auth/login') && !publicScreen) {
                    window.location.href = '/auth/login';
                }
            }
        }

        return Promise.reject({
            status,
            message,
            data: error?.response?.data,
        });
    }
);

// =======================================
// SERVICES
// =======================================

// ---------- ROLES ----------
export const roleService = {
    addRole: (body) =>
        api.post(API_PATHS.ROLES.ADD_ROLE, body),

    getAllRoles: () =>
        api.get(API_PATHS.ROLES.GET_ALL_ROLES),

    getRoleById: (id) =>
        api.get(API_PATHS.ROLES.GET_ROLE_BY_ID(id)),

    updateRole: (id, body) =>
        api.put(API_PATHS.ROLES.UPDATE_ROLE(id), body),

    deleteRole: (id) =>
        api.put(API_PATHS.ROLES.DELETE_ROLE(id)),
};

// ---------- CARS ----------
export const carService = {
    addCar: (body) =>
        api.post(API_PATHS.CARS.ADD_CAR, body),

    getAllCars: () =>
        api.get(API_PATHS.CARS.GET_ALL_CARS),

    getCarById: (id) =>
        api.get(API_PATHS.CARS.GET_CAR_BY_ID(id)),

    updateCar: (id, body) =>
        api.put(API_PATHS.CARS.UPDATE_CAR(id), body),

    deleteCar: (id) =>
        api.put(API_PATHS.CARS.DELETE_CAR(id)),
};

// ---------- RATING & TIP ----------
export const ratingService = {
    addRatingOrTip: (body) =>
        api.post(API_PATHS.RATING_TIP.ADD_RATING_TIP, body),

    getAllRatings: () =>
        api.get(API_PATHS.RATING_TIP.GET_ALL_RATING_TIP),

    getRatingsByDriver: (driverId) =>
        api.get(API_PATHS.RATING_TIP.GET_RATING_BY_DRIVER(driverId)),

    getRatingById: (id) =>
        api.get(API_PATHS.RATING_TIP.GET_RATING_BY_ID(id)),

    updateRating: (id, body) =>
        api.put(API_PATHS.RATING_TIP.UPDATE_RATING(id), body),

    deleteRating: (id) =>
        api.put(API_PATHS.RATING_TIP.DELETE_RATING(id)),
};

// ---------- DRIVER ----------
export const driverService = {
    register: (body) =>
        api.post(API_PATHS.DRIVER_AUTH.REGISTER, body),

    login: (body) =>
        api.post(API_PATHS.DRIVER_AUTH.LOGIN, body),

    getProfile: (id) =>
        api.get(API_PATHS.DRIVER_MANAGEMENT.GET_PROFILE(id)),

    getChauffeurProfile: (id) =>
        api.get(API_PATHS.DRIVER_MANAGEMENT.GET_CHAUFFEUR_PROFILE(id)),

    updateProfile: (id, body) =>
        api.put(API_PATHS.DRIVER_MANAGEMENT.UPDATE_PROFILE(id), body),

    deleteProfile: (id) =>
        api.put(API_PATHS.DRIVER_MANAGEMENT.DELETE_PROFILE(id)),

    getAllDrivers: (body) =>
        api.post(API_PATHS.DRIVER_MANAGEMENT.GET_ALL_USERS, body),
};

// ---------- USER MANAGEMENT ----------
export const userService = {
    getUserProfile: (id) =>
        api.get(API_PATHS.USER_MANAGEMENT.GET_USER_PROFILE(id)),

    updateUserProfile: (id, body) =>
        api.put(API_PATHS.USER_MANAGEMENT.UPDATE_USER_PROFILE(id), body),

    deleteUserProfile: (id) =>
        api.put(API_PATHS.USER_MANAGEMENT.DELETE_USER_PROFILE(id)),

    getAllUsers: (body) =>
        api.post(API_PATHS.USER_MANAGEMENT.GET_ALL_USERS, body),
};

// ---------- CAR WASH PRICING ----------
// Packages and add-ons take JSON. Vehicles take multipart/form-data because the
// endpoint also accepts an image; we omit the file so the existing image stays.

export const packageService = {
    getAll: () => api.get(API_PATHS.PACKAGES.GET_ALL),

    getOne: (id) => api.get(API_PATHS.PACKAGES.GET_ONE(id)),

    add: (body) => api.post(API_PATHS.PACKAGES.ADD, body),

    update: (id, body) => api.put(API_PATHS.PACKAGES.UPDATE(id), body),

    remove: (id) => api.put(API_PATHS.PACKAGES.DELETE(id)),
};

export const addonService = {
    getAll: () => api.get(API_PATHS.ADDONS.GET_ALL),

    getOne: (id) => api.get(API_PATHS.ADDONS.GET_ONE(id)),

    add: (body) => api.post(API_PATHS.ADDONS.ADD, body),

    update: (id, body) => api.put(API_PATHS.ADDONS.UPDATE(id), body),

    remove: (id) => api.put(API_PATHS.ADDONS.DELETE(id)),
};

export const vehicleService = {
    getAll: () => api.get(API_PATHS.VEHICLES.GET_ALL),

    getOne: (id) => api.get(API_PATHS.VEHICLES.GET_ONE(id)),

    // `body` is a FormData instance. Content-Type is cleared so the browser
    // sets multipart/form-data with the correct boundary.
    add: (body) =>
        api.post(API_PATHS.VEHICLES.ADD, body, {
            headers: { 'Content-Type': undefined },
        }),

    update: (id, body) =>
        api.put(API_PATHS.VEHICLES.UPDATE(id), body, {
            headers: { 'Content-Type': undefined },
        }),

    remove: (id) => api.put(API_PATHS.VEHICLES.DELETE(id)),
};

// ---------- BOOKING ----------
export const bookingService = {
    updateBooking: (id, body, config = {}) =>
        api.put(API_PATHS.BOOKING.UPDATE_BOOKING(id), body, config),

    createBooking: (body, config = {}) =>
        api.post(API_PATHS.BOOKING.CREATE_BOOKING, body, config),

    updateStatus: (body) =>
        api.post(API_PATHS.BOOKING.UPDATE_STATUS, body),

    getAllBookings: (body) =>
        api.post(API_PATHS.BOOKING.GET_ALL_BOOKINGS, body),

    getBookingById: (id) =>
        api.get(API_PATHS.BOOKING.GET_BOOKING_BY_ID(id)),

    getRecentBookings: () =>
        api.get(API_PATHS.BOOKING.GET_RECENT_BOOKINGS),

    /** Public queue for the TV (no names or phones). */
    queueToday: () => api.get('/api/v1/booking/queue-today'),

    deleteBooking: (id, body) =>
        api.put(API_PATHS.BOOKING.DELETE_BOOKING(id), body),

    uploadReceipt: (id, body, config = {}) =>
        api.post(API_PATHS.BOOKING.UPLOAD_RECEIPT(id), body, config),
};

export const activityLogService = {
    getAll: (params) =>
        api.get(API_PATHS.ACTIVITY_LOG.GET_ALL, { params }),
};

// ---------- WHATSAPP BROADCAST ----------
export const broadcastService = {
    getSettings: () => api.get(API_PATHS.BROADCAST.SETTINGS),

    saveSettings: (body) => api.put(API_PATHS.BROADCAST.SETTINGS, body),

    previewAudience: (audience) =>
        api.post(API_PATHS.BROADCAST.AUDIENCE_PREVIEW, { audience }),

    getAll: () => api.get(API_PATHS.BROADCAST.GET_ALL),

    add: (body) => api.post(API_PATHS.BROADCAST.ADD, body),

    update: (id, body) => api.put(API_PATHS.BROADCAST.UPDATE(id), body),

    remove: (id) => api.put(API_PATHS.BROADCAST.DELETE(id)),

    getOptOuts: () => api.get(API_PATHS.BROADCAST.OPT_OUTS),

    addOptOut: (body) => api.post(API_PATHS.BROADCAST.OPT_OUTS, body),

    removeOptOut: (phone) => api.put(API_PATHS.BROADCAST.OPT_OUT_DELETE(phone)),

    // No params: every template (the broadcast form). { page, limit }: one page.
    getTemplates: (params) => api.get(API_PATHS.BROADCAST.TEMPLATES, params ? { params } : undefined),

    addTemplate: (body) => api.post(API_PATHS.BROADCAST.TEMPLATE_ADD, body),

    updateTemplate: (id, body) => api.put(API_PATHS.BROADCAST.TEMPLATE_UPDATE(id), body),

    removeTemplate: (id) => api.put(API_PATHS.BROADCAST.TEMPLATE_DELETE(id)),

    submitTemplate: (id) => api.post(API_PATHS.BROADCAST.TEMPLATE_SUBMIT(id)),

    syncTemplates: () => api.post(API_PATHS.BROADCAST.TEMPLATE_SYNC),

    sendTestTemplate: (id, body) => api.post(API_PATHS.BROADCAST.TEMPLATE_TEST(id), body),

    checkConnection: () => api.post(API_PATHS.BROADCAST.SETTINGS_CHECK),

    send: (id) => api.post(API_PATHS.BROADCAST.SEND(id)),
    /** Stops a broadcast that is sending: no more messages go out (it becomes Cancelled). */
    stop: (id) => api.post(API_PATHS.BROADCAST.STOP(id)),

    getRecipients: (id) => api.get(API_PATHS.BROADCAST.RECIPIENTS(id)),
};

// ---------- INVENTORY ----------
export const inventoryService = {
    getItems: () => api.get(API_PATHS.INVENTORY.ITEMS),

    addItem: (body) => api.post(API_PATHS.INVENTORY.ITEM_ADD, body),

    updateItem: (id, body) => api.put(API_PATHS.INVENTORY.ITEM_UPDATE(id), body),

    removeItem: (id, reason) => api.put(API_PATHS.INVENTORY.ITEM_DELETE(id), { reason }),

    /** params: { item_id, type, from, to, page, limit } */
    getMovements: (params) => api.get(API_PATHS.INVENTORY.MOVEMENTS, { params }),

    /** body: { item_id, type: in|use|sell|adjust, quantity | counted, unit_price, note } */
    addMovement: (body) => api.post(API_PATHS.INVENTORY.MOVEMENT_ADD, body),

    getSummary: (params) => api.get(API_PATHS.INVENTORY.SUMMARY, { params }),

    /** params: { from, to } (both required) */
    getConsumption: (params) => api.get(API_PATHS.INVENTORY.CONSUMPTION, { params }),

    getMachinery: () => api.get(API_PATHS.INVENTORY.MACHINERY),

    addMachine: (body) => api.post(API_PATHS.INVENTORY.MACHINE_ADD, body),

    updateMachine: (id, body) => api.put(API_PATHS.INVENTORY.MACHINE_UPDATE(id), body),

    removeMachine: (id, reason) => api.put(API_PATHS.INVENTORY.MACHINE_DELETE(id), { reason }),
};

// ---------- CUSTOMERS + VEHICLES (job cards) ----------
export const walkInCustomerService = {
    /** q: phone, plate or name → { customers, past_orders } */
    search: (q) => api.get(API_PATHS.CUSTOMERS.SEARCH, { params: { q } }),

    /** body: { name, phone, email?, notes?, vehicle?: { plate, vehicle_type, make, model, color, year } } */
    add: (body) => api.post(API_PATHS.CUSTOMERS.ADD, body),

    getOne: (id) => api.get(API_PATHS.CUSTOMERS.ONE(id)),

    /** The profile: { customer, job_cards, orders, stats } */
    history: (id) => api.get(API_PATHS.CUSTOMERS.HISTORY(id)),

    update: (id, body) => api.put(API_PATHS.CUSTOMERS.UPDATE(id), body),

    addVehicle: (customerId, body) => api.post(API_PATHS.CUSTOMERS.VEHICLE_ADD(customerId), body),

    updateVehicle: (id, body) => api.put(API_PATHS.CUSTOMERS.VEHICLE_UPDATE(id), body),
};

// ---------- MEMBERSHIP CARDS ----------
export const membershipService = {
    /** { plans, regular_wash, vip_wash, payment_methods } */
    plans: () => api.get(API_PATHS.MEMBERSHIP.PLANS),
    /** params: { state, search, page, limit } → { data, pagination } */
    list: (params) => api.get(API_PATHS.MEMBERSHIP.LIST, { params }),
    summary: () => api.get(API_PATHS.MEMBERSHIP.SUMMARY),
    /** q: the scanned QR text, a member number or a plate → data: card or null */
    lookup: (q) => api.get(API_PATHS.MEMBERSHIP.LOOKUP, { params: { q } }),
    get: (id) => api.get(API_PATHS.MEMBERSHIP.GET(id)),
    /** body: { plan, phone, name, cars: [{ plate, vehicle_type, car_name?, holder_name?, member_phone? }], payment_method, note? } */
    sell: (body) => api.post(API_PATHS.MEMBERSHIP.SELL, body),
    activate: (id, payment_method) => api.post(API_PATHS.MEMBERSHIP.ACTIVATE(id), { payment_method }),
    renew: (id, payment_method) => api.post(API_PATHS.MEMBERSHIP.RENEW(id), { payment_method }),
    /** kind: regular | vip */
    use: (id, kind, booking_id) => api.post(API_PATHS.MEMBERSHIP.USE(id), { kind, booking_id }),
    undoUse: (useId) => api.post(API_PATHS.MEMBERSHIP.UNDO_USE(useId)),
    /** body: { holder_name?, car_name?, member_phone? } — member_phone "" stops sharing */
    update: (id, body) => api.put(API_PATHS.MEMBERSHIP.UPDATE(id), body),
    /**
     * Super Admin only. body: { kind: customer|misuse|other, reason,
     * refund_amount?, refund_method?: original|Wallet, paid_now? }
     */
    cancel: (id, body) => api.put(API_PATHS.MEMBERSHIP.CANCEL(id), body),
    /** The policy's numbers: refund hours / days, walk-in prices */
    policy: () => api.get(API_PATHS.MEMBERSHIP.POLICY),
    /** kind: customer | misuse | other → the rule, refund and end date if cancelled now */
    cancelPreview: (id, kind) => api.get(API_PATHS.MEMBERSHIP.CANCEL_PREVIEW(id), { params: { kind } }),
    /** Super Admin: confirm a request from the app. body: { refund_amount?, refund_method?, paid_now?, note? } */
    approveCancel: (cancellationId, body) => api.post(API_PATHS.MEMBERSHIP.APPROVE_CANCEL(cancellationId), body),
    /** Super Admin: the note is sent to the member */
    declineCancel: (cancellationId, note) => api.post(API_PATHS.MEMBERSHIP.DECLINE_CANCEL(cancellationId), { note }),
    refundPaid: (cancellationId) => api.post(API_PATHS.MEMBERSHIP.REFUND_PAID(cancellationId)),
    renewal: (id, on) => api.put(API_PATHS.MEMBERSHIP.RENEWAL(id), { on }),
    /** Car sold or changed: move the card to the new plate */
    changeCar: (id, plate, vehicle_type) => api.put(API_PATHS.MEMBERSHIP.CHANGE_CAR(id), { plate, vehicle_type }),
    /** Super Admin */
    suspend: (id, reason) => api.post(API_PATHS.MEMBERSHIP.SUSPEND(id), { reason }),
    unsuspend: (id) => api.post(API_PATHS.MEMBERSHIP.UNSUSPEND(id)),
    extensions: () => api.get(API_PATHS.MEMBERSHIP.EXTENSIONS),
    /** Super Admin: service stopped more than 2 days in a row → add days to every active card */
    extendAll: (days, reason) => api.post(API_PATHS.MEMBERSHIP.EXTENSIONS, { days, reason }),
};

// ---------- CUSTOMER WALLET ----------
export const walletService = {
    /** Every wallet: [{ id, phone, name, balance }] */
    list: () => api.get(API_PATHS.WALLET.LIST),

    /** { phone, wallet (null if none yet), transactions } */
    get: (phone) => api.get(API_PATHS.WALLET.GET, { params: { phone } }),

    /** body: { phone, name, amount, bonus?, payment_method (Cash/Card/Fawran), note? } */
    topUp: (body) => api.post(API_PATHS.WALLET.TOPUP, body),

    /** Super Admin only. body: { phone, amount, payment_method, note } */
    refund: (body) => api.post(API_PATHS.WALLET.REFUND, body),

    /**
     * Pays an order from its customer's wallet → { wallet, paid, rest, rest_method }.
     * Whole order by default; with { amount, rest_method } only the amount comes
     * from the wallet and the rest is paid by rest_method (Cash / Card).
     */
    payOrder: (bookingId, { amount, rest_method } = {}) =>
      api.post(API_PATHS.WALLET.PAY, { booking_id: bookingId, ...(amount !== undefined ? { amount, rest_method } : {}) }),


    /** Gives a wallet payment back and marks the order unpaid → { wallet, returned } */
    undoPayment: (bookingId) => api.post(API_PATHS.WALLET.UNDO_PAYMENT, { booking_id: bookingId }),

    /** Wallet changes from..to (YYYY-MM-DD), a day wider each side; filter by local day. */
    transactions: (from, to) => api.get(API_PATHS.WALLET.TRANSACTIONS, { params: { from, to } }),
};

// ---------- JOB CARDS ----------
export const jobCardService = {
    /** params: { status ('active' or one status), search, page, limit } */
    getAll: (params) => api.get(API_PATHS.JOB_CARDS.GET_ALL, { params }),

    getOne: (id) => api.get(API_PATHS.JOB_CARDS.ONE(id)),

    add: (body) => api.post(API_PATHS.JOB_CARDS.ADD, body),

    update: (id, body) => api.put(API_PATHS.JOB_CARDS.UPDATE(id), body),

    /** body: { status, note?, technician?, qc? (ticked checklist keys, needed for ready) } */
    setStatus: (id, body) => api.post(API_PATHS.JOB_CARDS.STATUS(id), body),

    technicians: () => api.get(API_PATHS.JOB_CARDS.TECHNICIANS),

    /** Ready → an order with payment → Delivered. body: { payment_method, payment_type?, payment_status } */
    invoice: (id, body) => api.post(API_PATHS.JOB_CARDS.INVOICE(id), body),

    /** "Create job card" on an order (backend id): copies customer, car and services, keeps the order id. → { linked, data } */
    fromOrder: (bookingId) => api.post(API_PATHS.JOB_CARDS.FROM_ORDER(bookingId)),

    /** A job card made by hand gets the customer's order (same plate). */
    linkOrder: (id, bookingId) => api.post(API_PATHS.JOB_CARDS.LINK_ORDER(id), { booking_id: bookingId }),

    /** formData: photos (1–6 photos or videos), caption?, stage? (check_in | after) */
    addPhotos: (id, formData) => api.post(API_PATHS.JOB_CARDS.PHOTOS(id), formData, { headers: { 'Content-Type': undefined }, timeout: 120000 }),

    /** The photo/video file (private: loaded with the login, as a blob). */
    getPhoto: (photoId) => api.get(API_PATHS.JOB_CARDS.PHOTO(photoId), { responseType: 'blob', timeout: 60000 }),

    removePhoto: (photoId) => api.put(API_PATHS.JOB_CARDS.PHOTO_DELETE(photoId)),

    /** Turns on the customer's private inspection link → { token } (keeps an existing one). */
    inspectionLink: (id) => api.post(API_PATHS.JOB_CARDS.INSPECTION_LINK(id)),

    /** Turns the link off: the customer's page stops working. */
    removeInspectionLink: (id) => api.put(API_PATHS.JOB_CARDS.INSPECTION_LINK_DELETE(id)),
};

// ---------- FEEDBACK (after-service WhatsApp request + ratings) ----------
export const feedbackService = {
    /** params: { page, limit, stars (low|mid|high), source (app|link), from, to (YYYY-MM-DD), search } → { rows, total, summary } */
    list: (params) => api.get(API_PATHS.FEEDBACK.LIST, { params }),

    /** → { auto, delay_minutes, repeat_days, template_name, google_review_url, ready, problems, template } */
    getSettings: () => api.get(API_PATHS.FEEDBACK.SETTINGS),

    /** Super Admin. Only the fields given. */
    saveSettings: (body) => api.put(API_PATHS.FEEDBACK.SETTINGS, body),

    /** Send (or send again) the WhatsApp request for a collected order (backend id). */
    send: (bookingId) => api.post(API_PATHS.FEEDBACK.SEND(bookingId)),
};

// ---------- EXPENSES (Super Admin) ----------
// add / update take a FormData (optional "bill" file). Content-Type is cleared
// so the browser sets multipart/form-data with the right boundary.
const MULTIPART = { headers: { 'Content-Type': undefined } };

export const expenseService = {
    /** params: { type, from, to, search, page, limit } */
    getAll: (params) => api.get(API_PATHS.EXPENSES.GET_ALL, { params }),

    getSummary: (params) => api.get(API_PATHS.EXPENSES.SUMMARY, { params }),

    /** The bill file as a Blob (it needs the login, so it can't be a plain link). */
    getBill: (id) => api.get(API_PATHS.EXPENSES.BILL(id), { responseType: 'blob', timeout: 60000 }),

    add: (formData) => api.post(API_PATHS.EXPENSES.ADD, formData, { ...MULTIPART, timeout: 60000 }),

    update: (id, formData) => api.put(API_PATHS.EXPENSES.UPDATE(id), formData, { ...MULTIPART, timeout: 60000 }),

    remove: (id, reason) => api.put(API_PATHS.EXPENSES.DELETE(id), { reason }),
};
