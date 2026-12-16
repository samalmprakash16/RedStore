import express from "express";
import redStoreApp from "./server/index.js";

const app = express();
app.use(redStoreApp);

export default app;
