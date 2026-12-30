import mongoose from "mongoose";

const orderItemSchema = new mongoose.Schema({
    productId: {type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true},
    name: {type: String, required: true, trim: true, maxlength: 120},
    unitPrice: {type: Number, required: true, min: 1},
    quantity: {type: Number, required: true, min: 1, max: 99},
    lineTotal: {type: Number, required: true, min: 1}
}, {_id: false});

const deliveryAddressSchema = new mongoose.Schema({
    fullName: {type: String, required: true, trim: true, maxlength: 100},
    phone: {type: String, required: true, trim: true, maxlength: 16},
    addressLine1: {type: String, required: true, trim: true, maxlength: 180},
    addressLine2: {type: String, trim: true, maxlength: 180, default: ""},
    city: {type: String, required: true, trim: true, maxlength: 80},
    state: {type: String, required: true, trim: true, maxlength: 80},
    postalCode: {type: String, required: true, trim: true, maxlength: 10}
}, {_id: false});

const orderSchema = new mongoose.Schema({
    userId: {type: mongoose.Schema.Types.ObjectId, ref: "User", required: true},
    items: {type: [orderItemSchema], required: true, validate: items => items.length > 0},
    shippingAddress: {type: deliveryAddressSchema, required: true},
    paymentMethod: {type: String, enum: ["cash_on_delivery"], required: true},
    status: {type: String, enum: ["placed", "cancelled", "delivered"], default: "placed", required: true},
    total: {type: Number, required: true, min: 1}
}, {timestamps: true, collection: "orders"});

orderSchema.index({userId:  1, createdAt: -1});
orderSchema.index({status: 1, createdAt: -1});

export default mongoose.model("Order", orderSchema);
