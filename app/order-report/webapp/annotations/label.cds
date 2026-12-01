using OrderService as srv from '../../../../srv/order-service';

annotate srv.RegionVH with @(
    Common.SemanticKey: [ID],
    Identification    : [{Value: RegionName}]
) {
    @Common.Text           : RegionName
    @Common.TextArrangement: #TextFirst
    @title                 : '{@i18n>label.RegionID}'
    ID;

    @Common.Label          : '{@i18n>label.RegionName}'
    @title                 : '{@i18n>label.RegionName}'
    RegionName;
};

annotate srv.Orders with @title: 'Orders' {
    OrderID      @title        : '{@i18n>label.OrderID}';
    CustomerID   @title        : '{@i18n>label.CustomerID}';
    OrderDate    @title        : '{@i18n>label.OrderDate}';
    RequiredDate @title        : '{@i18n>label.RequiredDate}';
    ShippedDate  @title        : '{@i18n>label.ShippedDate}';
    Freight      @title        : '{@i18n>label.Freight}';
    Region       @title        : '{@i18n>label.Region}';
    OrderAmount  @title        : '{@i18n>label.OrderAmount}';
    Currency     @title        : '{@i18n>label.Currency}';
};
