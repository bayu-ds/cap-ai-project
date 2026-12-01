using {com.projects.order as db} from '../db/order';

@requires: 'authenticated-user'
service OrderService {
    @cds.readonly
    entity RegionVH as projection on db.Region;

    @cds.readonly
    @cds.persistence.skip
    entity Orders {
        key OrderID      : Integer;
            CustomerID   : String(5);
            OrderDate    : Date;
            RequiredDate : Date;
            ShippedDate  : Date;

            @Measures.ISOCurrency  : Currency
            Freight      : Decimal(19, 2);
            Region       : String(15);

            @Measures.ISOCurrency  : Currency
            OrderAmount  : Decimal(19, 2);

            @Semantics.currencyCode: true
            Currency     : String(5);
    }
}
