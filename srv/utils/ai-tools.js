import cds from "@sap/cds";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import fs from "node:fs";

/**
 * Creates Northwind order lookup tools bound to the current CAP request.
 * @param {object} req CAP request used to scope Northwind service transactions.
 * @returns {{tools: object[], toolMap: Record<string, object>}} Available tools and a name-to-tool lookup.
 */
export function getTools(req) {
  // get total order by region
  const getTotalOrdersByRegion = tool(
    async ({ region }) => {
      try {
        const northwind = await cds.connect.to("Northwind");
        const orderQuery = SELECT.from("Orders_Qries").where({ Region: region });
        const response = await northwind.tx(req).run(orderQuery);
        const totalCount = Array.isArray(response) ? response.length : 0;

        return `The total number of orders in region '${region}' is ${String(totalCount)}`;
      } catch (err) {
        req.error(400, `Error fetching total order by region: ${err.message}`);
      }
    },
    {
      name: "getTotalOrdersByRegion",
      description:
        "Get the total count of orders for a specific shipping region using the Northwind OData service.",
      schema: z.object({
        region: z.string().describe("The shipping region code or name, e.g., BC, WA, SP")
      })
    }
  );

  const getTotalOrderAmountByRegion = tool(
    async ({ region }) => {
      try {
        const northwind = await cds.connect.to("Northwind");
        const orderQuery = SELECT.from("Orders_Qries").where({ Region: region });
        const ordList = await northwind.tx(req).run(orderQuery);

        const orderTotalQry = SELECT.from("Order_Subtotals").where({
          OrderID: { in: ordList.map((ord) => ord.OrderID) }
        });
        const orderTotalList = await northwind.tx(req).run(orderTotalQry);
        const totalAmount = orderTotalList.reduce((sum, item) => sum + item.Subtotal, 0);

        return `The total order amount in region '${region}' is $${totalAmount.toFixed(2)}.`;
      } catch (err) {
        req.error(400, `Error fetching total order amount by region: ${err.message}`);
      }
    },
    {
      name: "getTotalOrderAmountByRegion",
      description:
        "Calculate total monetary order amount for a specific shipping region using the Northwind OData service.",
      schema: z.object({
        region: z.string().describe("The shipping region code or name, e.g., BC, WA, SP")
      })
    }
  );

  return {
    tools: [getTotalOrdersByRegion, getTotalOrderAmountByRegion],
    toolMap: {
      getTotalOrdersByRegion,
      getTotalOrderAmountByRegion
    }
  };
}

export function getAiConfig() {
  return JSON.parse(fs.readFileSync(new URL("../ai.config.json", import.meta.url), "utf8"));
}
