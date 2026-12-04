import React, { useState,useEffect } from "react";
import "./App.css";

const sampleProducts = [
  
  { id: 101, name: "Milk", category: "Dairy", price: 35.60, image: "/images/milk.jpg" },
  { id: 102, name: "Rice", category: "Groceries", price: 2000, image: "/images/rice.jpg" },
  { id: 103, name: "Bread", category: "Bakery", price: 40, image: "/images/bread.jpg" },
  { id: 104, name: "Apples", category: "Fruits", price: 120, image: "/images/apples.jpg" },
  { id: 105, name: "Cooking Oil", category: "Groceries", price: 150, image: "/images/oil.jpg" },
  { id: 106, name: "Juice", category: "Beverages", price: 80, image: "/images/juice.jpg" },
  { id: 107, name: "Eggs", category: "Dairy", price: 75, image: "/images/eggs.jpg" },
  { id: 108, name: "Biscuits", category: "Snacks", price: 30, image: "/images/biscuits.jpg" },

];

function App() {
  const [cart, setCart] = useState([]);
  const [paymentMethod, setPaymentMethod] = useState("UPI");
  const [showPayment, setShowPayment] = useState(false);
 
const createPayment = async (paymentResult) => {
  try {
    // First, create a payment session
    const response = await fetch("http://127.0.0.1:5000/create-payment", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
body: JSON.stringify({
  payment_method: paymentMethod,
  cart_items: cart.map((item) => ({
    product_id: item.product_id,
    quantity: item.quantity
  }))
})
});

const data = await response.json();

    if (!response.ok) {
      alert(data.error || "Unable to create payment");
      return;
    }

    console.log("Payment session:", data);

    // Next, confirm the mock payment result
    const confirmResponse = await fetch("http://127.0.0.1:5000/confirm-payment", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        payment_id: data.payment_id,
        payment_result: paymentResult
      })
    });

    
const confirmData = await confirmResponse.json();

if (!confirmResponse.ok) {
  alert(confirmData.error || "Payment confirmation failed");
  return;
}

console.log("Payment confirmation:", confirmData);

if (paymentResult === "SUCCESS") {
  // Fetch the latest stock from PostgreSQL through Flask
  await fetchProducts();
  setReceipt({
  ...confirmData,
  items: cart,
  payment_method: paymentMethod,
  sale_date: new Date().toLocaleString()
});

  // Clear the cart after successful payment
  setCart([]);

  alert("Payment successful! Stock updated.");
} else {
  alert("Payment failed! Stock remains unchanged.");
}

setShowPayment(false);


  } catch (error) {
    console.error("Payment error:", error);
    alert("Unable to connect to payment server.");
  }
};

   
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [products, setProducts] = useState([]);
  const [receipt, setReceipt] = useState(null);
  const [sales, setSales] = useState([]);
const [showSales, setShowSales] = useState(false);
const [selectedSale, setSelectedSale] = useState(null);
const [saleItems, setSaleItems] = useState([]);
 const fetchProducts = async () => {
  try {
    const response = await fetch("http://127.0.0.1:5000/products");

    if (!response.ok) {
      throw new Error("Failed to fetch products");
    }

    const data = await response.json();
    setProducts(data);
  } catch (error) {
    console.error("Error fetching products:", error);
  }
};

useEffect(() => {
  fetchProducts();
}, []);
const fetchSales = async () => {
  try {
    const response = await fetch("http://127.0.0.1:5000/sales");

    if (!response.ok) {
      throw new Error("Failed to fetch sales");
    }

    const data = await response.json();
    setSales(data);

  } catch (error) {
    console.error("Sales history error:", error);
  }
};
const fetchSaleReceipt = async (sale) => {
  try {
    const response = await fetch(
      `http://127.0.0.1:5000/sales/${sale.sale_id}/items`
    );

    const data = await response.json();

    if (!response.ok) {
      alert(data.error || "Unable to fetch receipt");
      return;
    }

    setSelectedSale(sale);
    setSaleItems(data);

  } catch (error) {
    console.error("Receipt error:", error);
    alert("Unable to load receipt");
  }
};

  const categories = [
    "All", "Groceries", "Dairy", "Bakery",
    "Fruits", "Beverages", "Snacks"
  ];

  const addToCart = (product) => {
  setCart((current) => {
    const existing = current.find(
      (item) => item.product_id === product.product_id
    );

    const currentQuantity = existing ? existing.quantity : 0;

    if (currentQuantity >= product.stock_quantity) {
      alert(`Only ${product.stock_quantity} units of ${product.product_name} are available!`);
      return current;
    }

    if (existing) {
      return current.map((item) =>
        item.product_id === product.product_id
          ? { ...item, quantity: item.quantity + 1 }
          : item
      );
    }

    return [...current, { ...product, quantity: 1 }];
  });
};

 const changeQuantity = (product_id, amount) => {
  setCart((current) =>
    current.map((item) => {
      if (item.product_id === product_id) {
        const newQuantity = item.quantity + amount;

        if (newQuantity > item.stock_quantity) {
          alert(`Only ${item.stock_quantity} units are available!`);
          return item;
        }

        return { ...item, quantity: newQuantity };
      }

      return item;
    }).filter((item) => item.quantity > 0)
  );
};
  const filteredProducts = products.filter((product) => {
  const matchesSearch = product.product_name
    .toLowerCase()
    .includes(search.toLowerCase());

  return matchesSearch;
});
  const subtotal = cart.reduce(
  (total, item) => total + Number(item.price) * item.quantity,
  0
);

const gstAmount = cart.reduce(
  (total, item) =>
    total +
    (Number(item.price) *
      item.quantity *
      Number(item.gst_rate)) / 100,
  0
);

const grandTotal = subtotal + gstAmount;
  return (
    <div className="pos-app">

      <header className="pos-header">
  <h2>Supermarket POS</h2>

  <span>Cashier Register</span>

  <button
    onClick={() => {
      fetchSales();
      setShowSales(true);
    }}
    
  >
    Sales History
  </button>
  <span>● Register Open</span>
</header>

{showPayment && (
  <div className="payment-modal">
    <div className="payment-modal-content">

      <h2>Mock Payment Gateway</h2>

      <h1>₹{grandTotal.toFixed(2)}</h1>

      <p>Payment Method: {paymentMethod}</p>

      <p>Select payment result for testing:</p>
<button onClick={() => createPayment("SUCCESS")}>
  Simulate Success
</button>

      <button onClick={() => createPayment("FAILED")}>
  Simulate Failure
</button>

      <button onClick={() => setShowPayment(false)}>
        Cancel
      </button>

    </div>
  </div>
)}

{showSales && (
  <section className="sales-history">
    <h2>Sales History</h2>

    <button onClick={() => setShowSales(false)}>
      Back to POS
    </button>

    <table>
      <thead>
        <tr>
          <th>Sale ID</th>
          <th>Cashier</th>
          <th>Payment</th>
          <th>Subtotal</th>
          <th>GST</th>
          <th>Total</th>
          <th>Status</th>
          <th>Action</th>
        </tr>
      </thead>

      <tbody>
        {sales.map((sale) => (
          <tr key={sale.sale_id}>
            <td>{sale.sale_id}</td>
            <td>{sale.cashier_name}</td>
            <td>{sale.payment_method || "N/A"}</td>
            <td>₹{sale.subtotal.toFixed(2)}</td>
            <td>₹{sale.gst_amount.toFixed(2)}</td>
            <td>₹{sale.total_amount.toFixed(2)}</td>
            <td>{sale.payment_status}</td>
            <td>
  <button onClick={() => fetchSaleReceipt(sale)}>
    View Receipt
  </button>
</td>
          </tr>
        ))}
      </tbody>
    </table>

    {sales.length === 0 && <p>No sales records found.</p>}
  </section>
)}

{selectedSale && (
  <div className="receipt">
    <h2>Supermarket POS</h2>
    <h3>Previous Sales Receipt</h3>

    <p>Sale ID: {selectedSale.sale_id}</p>
    <p>Cashier: {selectedSale.cashier_name}</p>
    <p>Payment: {selectedSale.payment_method || "N/A"}</p>
    <p>Date: {selectedSale.sale_date}</p>

    <hr />

    <h4>Purchased Items</h4>

    {saleItems.map((item, index) => (
      <div className="receipt-item" key={index}>
        <span>
          {item.product_name} × {item.quantity}
        </span>
        <span>
          ₹{item.line_total.toFixed(2)}
        </span>
      </div>
    ))}

    <hr />

    <p>Subtotal: ₹{selectedSale.subtotal.toFixed(2)}</p>
    <p>GST: ₹{selectedSale.gst_amount.toFixed(2)}</p>

    <h3>Total: ₹{selectedSale.total_amount.toFixed(2)}</h3>

    <p>Status: {selectedSale.payment_status}</p>

    <button onClick={() => window.print()}>
      Print Receipt
    </button>

    <button onClick={() => setSelectedSale(null)}>
      Close Receipt
    </button>
  </div>
)}

      <main className="pos-layout">
<section className="products-section">

  <input
    className="product-search"
    type="text"
    placeholder="Search products..."
    value={search}
    onChange={(event) => setSearch(event.target.value)}
  />

  <div className="categories">
    {categories.map((item) => (
      <button
        key={item}
        className={category === item ? "selected" : ""}
        onClick={() => setCategory(item)}
      >
        {item}
      </button>
    ))}
  </div>

  <div className="product-grid">
    {filteredProducts.map((product) => (
      <button
        className="product-card"
        key={product.product_id}
        onClick={() => addToCart(product)}
      >
        <img
  className="product-image"
  src={`/images/${{
  Milk: "milk",
  Rice: "rice",
  Bread: "bread",
  Apples: "apples",
  "Cooking Oil": "oil",
  Juice: "juice",
  Eggs: "eggs",
  Biscuits: "biscuits"
}[product.product_name]}.jpg`}
  alt={product.product_name}
/>
        <strong>{product.product_name}</strong>
        <span>₹{Number(product.price).toFixed(2)}</span>
        <span>Stock: {product.stock_quantity}</span>
      </button>
    ))}
  </div>

  {filteredProducts.length === 0 && (
    <p>No products found.</p>
  )}

</section>

        <aside className="cart-section">

          <h2>Current Order</h2>
          <p>{cart.length} different products</p>

          <div className="cart-items">

            {cart.map((item) => (
  <div className="cart-item" key={item.product_id}>

    <div>
      <strong>{item.product_name}</strong>
      <p>₹{Number(item.price).toFixed(2)}</p>
    </div>

    <div className="quantity-controls">
      <button onClick={() => changeQuantity(item.product_id, -1)}>
        −
      </button>

      <span>{item.quantity}</span>

      <button onClick={() => changeQuantity(item.product_id, 1)}>
        +
      </button>
    </div>

  </div>
))}

            {cart.length === 0 && (
              <p className="empty-cart">
                Your cart is empty. Select products.
              </p>
            )}

          </div>

          <div className="cart-total">
            <p>Subtotal: ₹{subtotal.toFixed(2)}</p>
<p>GST: ₹{gstAmount.toFixed(2)}</p>
<h2>Total: ₹{grandTotal.toFixed(2)}</h2>
          </div>
          <div className="payment-section">
  <h3>Select Payment Method</h3>

  <button
    onClick={() => setPaymentMethod("UPI")}
    className={paymentMethod === "UPI" ? "selected" : ""}
  >
    UPI
  </button>

  <button
    onClick={() => setPaymentMethod("CARD")}
    className={paymentMethod === "CARD" ? "selected" : ""}
  >
    Card
  </button>

  <p>Selected Payment: {paymentMethod}</p>
</div>

          <button
  className="payment-button"
  disabled={cart.length === 0}
  onClick={() => setShowPayment(true)}
>
  Proceed to Payment
</button>

        </aside>

      </main>

{receipt && (
  <div className="receipt">
    <h2>Supermarket POS</h2>
    <h3>Sales Receipt</h3>

    <p>Sale ID: {receipt.sale_id}</p>
    <p>Date: {receipt.sale_date}</p>

    <hr />

    <h4>Purchased Items</h4>

{receipt.items.map((item) => (
  <div className="receipt-item" key={item.product_id}>
    <span>
      {item.product_name} × {item.quantity}
    </span>
    <span>
      ₹{(Number(item.price) * item.quantity).toFixed(2)}
    </span>
  </div>
))}
    <hr />

    <p>Subtotal: ₹{Number(receipt.subtotal).toFixed(2)}</p>
    <p>GST: ₹{Number(receipt.gst_amount).toFixed(2)}</p>

    <h3>
      Total: ₹{Number(receipt.total_amount).toFixed(2)}
    </h3>

    <p>Payment: {receipt.payment_method}</p>
    <p>Status: {receipt.status}</p>

    <button onClick={() => window.print()}>
      Print Receipt
    </button>
  </div>
)}

    </div>
  );
}

export default App;
