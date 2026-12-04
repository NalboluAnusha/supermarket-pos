
from flask import Flask, jsonify, request
from flask_cors import CORS
from db import get_db_connection
import uuid
import json
from decimal import Decimal, ROUND_HALF_UP

app = Flask(__name__)
CORS(app)


# HOME ROUTE
@app.route("/")
def home():
    return "Welcome to Supermarket POS Backend!"


# GET ALL PRODUCTS
@app.route("/products", methods=["GET"])
def get_products():
    connection = get_db_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT product_id, product_name, brand,
                   price, stock_quantity, gst_rate
            FROM products
            ORDER BY product_id
        """)

        products = cursor.fetchall()
        result = []

        for product in products:
            result.append({
                "product_id": product[0],
                "product_name": product[1],
                "brand": product[2],
                "price": float(product[3]),
                "stock_quantity": product[4],
                "gst_rate": float(product[5])
            })

        return jsonify(result), 200

    except Exception as e:
        return jsonify({"error": str(e)}), 500

    finally:
        cursor.close()
        connection.close()


# CREATE MOCK PAYMENT SESSION
@app.route("/create-payment", methods=["POST"])
def create_payment():
    data = request.get_json()

    if not data:
        return jsonify({"error": "Invalid request"}), 400

    payment_method = data.get("payment_method")
    cart_items = data.get("cart_items")

    if payment_method not in ["UPI", "CARD"]:
        return jsonify({"error": "Invalid payment method"}), 400

    if not isinstance(cart_items, list) or not cart_items:
        return jsonify({"error": "Cart cannot be empty"}), 400

    connection = None
    cursor = None

    try:
        connection = get_db_connection()
        cursor = connection.cursor()

        subtotal = Decimal("0.00")
        gst_amount = Decimal("0.00")
        saved_items = []
        seen_products = set()

        for item in cart_items:
            product_id = item.get("product_id")
            quantity = item.get("quantity")

            if (type(product_id) is not int or product_id <= 0
                    or type(quantity) is not int or quantity <= 0):
                connection.rollback()
                return jsonify({"error": "Invalid product or quantity"}), 400

            if product_id in seen_products:
                connection.rollback()
                return jsonify({"error": "Duplicate product in cart"}), 400

            seen_products.add(product_id)

            cursor.execute("""
                SELECT product_id, price, gst_rate, stock_quantity
                FROM products
                WHERE product_id = %s
            """, (product_id,))

            product = cursor.fetchone()

            if product is None:
                connection.rollback()
                return jsonify({"error": "Product not found"}), 404

            price = Decimal(str(product[1]))
            gst_rate = Decimal(str(product[2]))
            stock = product[3]

            if quantity > stock:
                connection.rollback()
                return jsonify({
                    "error": "Insufficient stock",
                    "product_id": product_id,
                    "available_stock": stock
                }), 400

            line_total = (price * quantity).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )

            line_gst = (line_total * gst_rate / Decimal("100")).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )

            subtotal += line_total
            gst_amount += line_gst

            saved_items.append({
                "product_id": product_id,
                "quantity": quantity,
                "unit_price": str(price),
                "gst_rate": str(gst_rate),
                "line_total": str(line_total)
            })

        subtotal = subtotal.quantize(Decimal("0.01"))
        gst_amount = gst_amount.quantize(Decimal("0.01"))
        total_amount = subtotal + gst_amount

        payment_id = "MOCK-PAY-" + str(uuid.uuid4())

        cursor.execute("""
            INSERT INTO payments
            (payment_id, payment_method, amount, status, cart_items)
            VALUES (%s, %s, %s, %s, %s::jsonb)
        """, (
            payment_id,
            payment_method,
            total_amount,
            "PENDING",
            json.dumps(saved_items)
        ))

        connection.commit()

        return jsonify({
            "message": "Mock payment session created",
            "payment_id": payment_id,
            "payment_method": payment_method,
            "subtotal": float(subtotal),
            "gst_amount": float(gst_amount),
            "total_amount": float(total_amount),
            "status": "PENDING"
        }), 200

    except Exception as e:
        if connection:
            connection.rollback()

        return jsonify({"error": str(e)}), 500

    finally:
        if cursor:
            cursor.close()

        if connection:
            connection.close()

@app.route("/confirm-payment", methods=["POST"])
def confirm_payment():
    data = request.get_json()

    if not data:
        return jsonify({"error": "Invalid request"}), 400

    payment_id = data.get("payment_id")
    payment_result = data.get("payment_result")

    if not payment_id:
        return jsonify({"error": "Payment ID is required"}), 400

    if payment_result not in ["SUCCESS", "FAILED"]:
        return jsonify({"error": "Invalid payment result"}), 400

    connection = None
    cursor = None

    try:
        connection = get_db_connection()
        cursor = connection.cursor()

        # Lock payment to prevent duplicate processing
        cursor.execute("""
            SELECT status, amount, cart_items
            FROM payments
            WHERE payment_id = %s
            FOR UPDATE
        """, (payment_id,))

        payment = cursor.fetchone()

        if payment is None:
            connection.rollback()
            return jsonify({"error": "Payment not found"}), 404

        if payment[0] != "PENDING":
            connection.rollback()
            return jsonify({
                "error": "Payment has already been processed"
            }), 400

        # Failed payment: do not deduct inventory
        if payment_result == "FAILED":
            cursor.execute("""
                UPDATE payments
                SET status = 'FAILED'
                WHERE payment_id = %s
            """, (payment_id,))

            connection.commit()

            return jsonify({
                "message": "Mock payment failed",
                "payment_id": payment_id,
                "status": "FAILED"
            }), 200

        cart_items = payment[2]

        if not isinstance(cart_items, list) or not cart_items:
            connection.rollback()
            return jsonify({"error": "Payment cart is empty"}), 400

        subtotal = Decimal("0.00")
        gst_amount = Decimal("0.00")
        sale_items = []
        seen_products = set()

        # Lock products in sorted order
        for item in sorted(cart_items, key=lambda x: x["product_id"]):

            product_id = item["product_id"]
            quantity = item["quantity"]

            if (type(product_id) is not int or product_id <= 0
                    or type(quantity) is not int or quantity <= 0):
                connection.rollback()
                return jsonify({"error": "Invalid cart item"}), 400

            if product_id in seen_products:
                connection.rollback()
                return jsonify({"error": "Duplicate cart product"}), 400

            seen_products.add(product_id)

            cursor.execute("""
                SELECT product_id, price, gst_rate, stock_quantity
                FROM products
                WHERE product_id = %s
                FOR UPDATE
            """, (product_id,))

            product = cursor.fetchone()

            if product is None:
                connection.rollback()
                return jsonify({
                    "error": "Product not found",
                    "product_id": product_id
                }), 404

            price = Decimal(str(product[1]))
            gst_rate = Decimal(str(product[2]))
            available_stock = product[3]

            if quantity > available_stock:
                connection.rollback()
                return jsonify({
                    "error": "Insufficient stock",
                    "product_id": product_id,
                    "available_stock": available_stock
                }), 400

            line_total = (price * quantity).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )

            line_gst = (line_total * gst_rate / Decimal("100")).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )

            subtotal += line_total
            gst_amount += line_gst

            sale_items.append({
                "product_id": product_id,
                "quantity": quantity,
                "unit_price": price,
                "line_total": line_total
            })

        subtotal = subtotal.quantize(Decimal("0.01"))
        gst_amount = gst_amount.quantize(Decimal("0.01"))
        total_amount = subtotal + gst_amount

        # Verify amount against payment session
        if total_amount != Decimal(str(payment[1])):
            connection.rollback()
            return jsonify({
                "error": "Payment amount does not match checkout total"
            }), 400

        # Create sale and connect it to payment
        cursor.execute("""
            INSERT INTO sales
                (cashier_id, payment_id, subtotal, gst_amount,
                 total_amount, payment_status, inventory_updated)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            RETURNING sale_id
        """, (
            2,
            payment_id,
            subtotal,
            gst_amount,
            total_amount,
            "SUCCESS",
            False
        ))

        sale_id = cursor.fetchone()[0]

        # Save sale items and deduct inventory
        for item in sale_items:

            cursor.execute("""
                INSERT INTO sales_items
                (sale_id, product_id, quantity, unit_price, line_total)
                VALUES (%s, %s, %s, %s, %s)
            """, (
                sale_id,
                item["product_id"],
                item["quantity"],
                item["unit_price"],
                item["line_total"]
            ))

            cursor.execute("""
                UPDATE products
                SET stock_quantity = stock_quantity - %s
                WHERE product_id = %s
            """, (
                item["quantity"],
                item["product_id"]
            ))

        # Mark inventory as updated
        cursor.execute("""
            UPDATE sales
            SET inventory_updated = TRUE
            WHERE sale_id = %s
        """, (sale_id,))

        # Mark payment successful
        cursor.execute("""
            UPDATE payments
            SET status = 'SUCCESS'
            WHERE payment_id = %s
        """, (payment_id,))

        connection.commit()

        return jsonify({
            "message": "Payment and sale completed successfully",
            "payment_id": payment_id,
            "sale_id": sale_id,
            "subtotal": float(subtotal),
            "gst_amount": float(gst_amount),
            "total_amount": float(total_amount),
            "status": "SUCCESS"
        }), 200

    except Exception as e:
        if connection:
            connection.rollback()

        print("Payment confirmation error:", e)
        return jsonify({"error": str(e)}), 500
    finally:
        if cursor:
            cursor.close()

        if connection:
            connection.close()
            # SALES HISTORY API
@app.route("/sales", methods=["GET"])
def get_sales():

    connection = None
    cursor = None

    try:
        connection = get_db_connection()
        cursor = connection.cursor()

        cursor.execute("""
            SELECT
                s.sale_id,
                s.payment_id,
                u.username,
                p.payment_method,
                s.subtotal,
                s.gst_amount,
                s.total_amount,
                s.sale_date,
                s.payment_status
            FROM sales s
            LEFT JOIN users u
                ON s.cashier_id = u.user_id
            LEFT JOIN payments p
                ON s.payment_id = p.payment_id
            ORDER BY s.sale_date DESC
        """)

        rows = cursor.fetchall()

        sales = []

        for row in rows:
            sales.append({
                "sale_id": row[0],
                "payment_id": row[1],
                "cashier_name": row[2],
                "payment_method": row[3],
                "subtotal": float(row[4]),
                "gst_amount": float(row[5]),
                "total_amount": float(row[6]),
                "sale_date": row[7].isoformat() if row[7] else None,
                "payment_status": row[8]
            })

        return jsonify(sales), 200

    except Exception as e:
        print("Sales history error:", e)
        return jsonify({"error": str(e)}), 500

    finally:
        if cursor:
            cursor.close()

        if connection:
            connection.close()

# GET RECEIPT DETAILS FOR A SALE
@app.route("/sales/<int:sale_id>/items", methods=["GET"])
def get_sale_items(sale_id):

    connection = None
    cursor = None

    try:
        connection = get_db_connection()
        cursor = connection.cursor()

        cursor.execute("""
            SELECT
                p.product_name,
                si.quantity,
                si.unit_price,
                si.line_total
            FROM sales_items si
            JOIN products p
                ON si.product_id = p.product_id
            WHERE si.sale_id = %s
            ORDER BY si.sale_item_id
        """, (sale_id,))

        rows = cursor.fetchall()

        if not rows:
            return jsonify({
                "error": "No items found for this sale"
            }), 404

        items = []

        for row in rows:
            items.append({
                "product_name": row[0],
                "quantity": row[1],
                "unit_price": float(row[2]),
                "line_total": float(row[3])
            })

        return jsonify(items), 200

    except Exception as e:
        print("Receipt error:", e)
        return jsonify({"error": str(e)}), 500

    finally:
        if cursor:
            cursor.close()

        if connection:
            connection.close()



if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)