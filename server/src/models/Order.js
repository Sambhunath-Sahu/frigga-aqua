import mongoose from 'mongoose';
import { addFulfilmentIndexes, fulfilmentFields, paise, ref } from './shared.js';

const schema = new mongoose.Schema({
  ...fulfilmentFields,
  // Name and price are copied, so editing a product later never rewrites past orders.
  items: [{
    _id: false,
    product: ref('Product', { required: true }),
    name: String,
    size: String,
    quantity: { type: Number, min: 1, required: true },
    pricePaise: paise({ required: true }),
    linePaise: paise({ required: true }),
  }],
  itemsPaise: paise({ required: true }),
  deliveryPaise: paise({ default: 0 }),
}, { timestamps: true });

addFulfilmentIndexes(schema);
export default mongoose.model('Order', schema);
