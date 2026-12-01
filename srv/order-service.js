import cds from "@sap/cds";
import BaseService from "./base-service.js";
import { BadRequestError } from "./utils/error.js";
import { getDateFromOdataFormat } from "./utils/common.js";

export default class OrderService extends BaseService {
  async init() {
    this.on("READ", "Orders", this.OrdersReadHandler.bind(this));

    return super.init();
  }

  async OrdersReadHandler(req) {
    try {
      const cqnWhere = req.query?.SELECT?.where || [];
      const northwind = await cds.connect.to("Northwind");
      const originalQuery = req.query.SELECT;
      const orderQuery = SELECT.from("Orders_Qries");

      if (originalQuery) {
        if (originalQuery.where) orderQuery.where(originalQuery.where);
        if (originalQuery.orderBy) orderQuery.orderBy(originalQuery.orderBy);
        if (originalQuery.limit) orderQuery.limit(originalQuery.limit);
      }
      const isRegionFilterPresent = this.extractPropertyFromCqn(cqnWhere, "Region").length > 0;

      if (!isRegionFilterPresent) {
        orderQuery.where({ Region: { "!=": null } });
      }

      const orderList = await northwind.tx(req).run(orderQuery);
      const orderTotalQry = SELECT.from("Order_Subtotals").where({
        OrderID: { in: orderList.map((ord) => ord.OrderID) }
      });
      const orderTotalList = await northwind.tx(req).run(orderTotalQry);

      return orderList
        .filter((order) => order.Region)
        .map((order) => {
          const orderTotal = orderTotalList.find((total) => total.OrderID === order.OrderID);
          return {
            ...order,
            OrderDate: getDateFromOdataFormat(order.OrderDate),
            RequiredDate: getDateFromOdataFormat(order.RequiredDate),
            ShippedDate: getDateFromOdataFormat(order.ShippedDate),
            OrderAmount: orderTotal ? orderTotal.Subtotal : 0,
            Currency: order.Currency || "USD"
          };
        });
    } catch (err) {
      return this.rejectWithError(
        req,
        new BadRequestError(err instanceof Error ? err.message : String(err))
      );
    }
  }
}
